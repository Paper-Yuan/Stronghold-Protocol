// server/sim/content/ejibian.js — 炸惊模拟 规则14「敌方惊变」(ejibian_*) 的实际效果（敌方 21 张）。
//
// PORT NOTE (0.3.1-mod.4 → 0.3.3). Semantic port of modref/v2.1/server/sim/content/ejibian.js. 抽卡本身在 Match 侧
// （enterEnemyJibian：按稀有度摇 → 从 modes[*].enemyJibian.pool 抽一张）；本文件负责「抽到之后到底发生什么」。
// 传递路径：Match 每抽到一张就追加进 enemyJibianCards，各处在建 battle spec 时把它放进 `flags.enemyJibian`，
// 于是从抽到那一轮起的每一场战斗都带着它 —— 和牌面的「接下来每回合」一致。
//
// 战场侧（本文件，出怪时逐只结算）：
//   ejibian_qiangqiang        ？！强强？！    所有敌方单位（含领袖）基础数值 +20%
//   ejibian_liangbianzhibian  量变→质变      基础数值 −60%（出怪量 ×1.4 在 Match 侧）
//   ejibian_zhibianliangbian  质变→量变      基础数值 +30%（出怪量 ×0.6 在 Match 侧）
//   ejibian_jixingjun         急行军        移动速度 +40%
//   ejibian_longren           龙刃          近战伤害 +200%、失去远程攻击能力（领袖不受影响）
//   ejibian_xianfazhiren      先发制人      攻速 +90
//   ejibian_zhendejiade       真的假的      0.1% 概率三项基础数值变 1（并跳过其它数值惊变）
//   ejibian_tongxingzheng     通行证        两层次数盾（shieldHits：整次伤害被吃掉）
//   ejibian_shenweinancanglei 神威难藏泪    10% 物理 / 法术闪避
//   ejibian_jiban             羁绊          同名敌人同时在场上两只 → 双方基础数值 +50%，直到一只死亡 / 进蓝门
//   ejibian_douququ           斗蛐蛐        10% 概率复刻我方随机单位的数值
//   ejibian_gaodingtouer      搞定他们的头儿 领袖生命 −50%，道中敌人基础数值 +30%
//   ejibian_sakaziwushu       萨卡兹巫术    所有敌人造成伤害时附带该次伤害 10% 的凋亡损伤
//   ejibian_yijieshenjiang    异戒神将      每次受到攻击伤害减免 +0.025%，上限 90%
//   ejibian_jiangshiweicheng  丧尸围城      出怪量 ×2（Match 侧）
//   + 隐秘惊变 9 张（boss 专属，HIDDEN_CARDS）
// Match 侧（match/waves.js 的 applyJibianPlan / applyRuzhiSlime / applyYajue 与 content/bands/meta.js 的
// duckGlobal 消费）：MATCH_CARDS / matchJibianPlan / jibianDuckParams（+ duckParamsOf / duckEnemyKeys）/
// ruzhiSpawnCounts / ruzhiSlimeMods / applyRuzhiSlime / heavenTimeLimit / applyHiddenMatchCards。
//
// 数值口径：基础数值 = unit.base.X，乘区走 mods（atkMul / defMul / hpMul / moveMul / dmgDealtMul 是乘算，
// aspd / dodgePhys / dodgeArts 是加算）。所有加成都是 persist 的被动 buff。
//
// ADAPTATIONS to 0.3.3: `applyElement(battle, source, target, dmg)`（参考包的 sim/damage.js）已并入公开结算入口
// `battle.dealElementDamage({ source, target, amount, element })`；`Math.random()` 的兜底分支删除（server/sim 禁止）。

import { passiveBuff, buffParams } from './support/index.js';
import { createRng, deriveSeed } from '../rng.js';
// 次数怪（TIMES / 频次）判定：口径见 enemies/helpers.js 的 isHitCount（'ab:hitCount' buff）。
import { isHitCount } from './enemies.js';

const P = 'ejibian:';

/** 卡 id 列表（也接受单张卡的字符串写法）。 */
export function cardsOf(battle) {
  const v = battle && battle.flags ? battle.flags.enemyJibian : null;
  const list = Array.isArray(v) ? v : v ? [v] : [];
  return new Set(list.filter((x) => typeof x === 'string' && x));
}

/** 领袖（数据 rank BOSS / bosses.json 的 enemyKey，spawns.js 会置 unit.isBoss）。 */
const isBoss = (e) => !!(e && (e.isBoss === true || String(e.def && e.def.rank).toUpperCase() === 'BOSS'));

/**
 * 远程单位（simdata 归一化后的 def.applyWay / rangeRadius）。
 * ★ applyWay 有四种取值 MELEE / RANGED / NONE / **ALL**；'ALL' 本来就该算远程（项目自己的约定：
 *   op-nasti.js RANGED_WAYS、op-thorns.js、op-wang.js 都是 RANGED ∪ ALL），只认 'RANGED' 会让 16 个
 *   applyWay='ALL' 的敌人判不出远程，龙刃就不 disarm 它们。
 */
const isRanged = (e) => {
  const d = e && e.def;
  if (!d) return false;
  const way = String(d.applyWay || '').toUpperCase();
  if (way === 'RANGED' || way === 'ALL') return true;
  return Number(d.rangeRadius) > 0;
};

/** 会攻击的单位（applyWay NONE / profile.noAttack 的不算）。 */
const canAttack = (e) => {
  const d = e && e.def;
  if (!d) return false;
  if (String(d.applyWay || '').toUpperCase() === 'NONE') return false;
  return !(e.profile && e.profile.noAttack);
};

/** 三项基础数值 ×mul（乘区，hp 会按比例重算当前血量）。 */
const triple = (battle, e, tag, mul, extra = null) => passiveBuff(battle, e, P + tag, { atkMul: mul, defMul: mul, hpMul: mul }, extra || {});

/** 把 base 上的数值改成定值（真的假的 / 斗蛐蛐复刻用）：写完要 markDirty 让 e.s 重算，血量跟着走。 */
function pinBase(e, { atk, def, maxHp, res, aspd, bat }) {
  const b = e.base;
  if (Number.isFinite(atk)) b.atk = Math.max(0, atk);
  if (Number.isFinite(def)) b.def = Math.max(0, def);
  if (Number.isFinite(res)) b.res = res;
  if (Number.isFinite(aspd)) b.aspd = aspd;
  if (Number.isFinite(bat)) b.bat = bat;
  // 【次数怪】需要被攻击的次数 = 它的「血量」（每段伤害只扣 1 点）：这个次数不随任何数值膨胀变化，
  // 所以次数怪的 base.maxHp 一律不在这里改写（只动它的 atk / def / res / aspd / bat）。
  if (Number.isFinite(maxHp) && !isHitCount(e)) b.maxHp = Math.max(1, maxHp);
  e.markDirty();
  void e.s;
  e.hp = e.s.maxHp;
}

// ===============================================================================================================
// 隐秘惊变（boss 专属，HIDDEN_CARDS）：9 张写在 install 里，第 10 张是潘多拉·敌（PANDORA_ID / 见文件末）。
// ===============================================================================================================
const HIDDEN_CARDS = Object.freeze({
  snap: 'ejibian_hidden_snap',            // 打个响指：所有盟约层数 -50%（Match 侧）
  absolute: 'ejibian_hidden_absolute',    // 绝对数值：boss 生命 +1000%、攻击 +100%
  song: 'ejibian_hidden_song',            // 甜美歌喉：每 15 s 全场干员吃 boss 30% 攻击的神经损伤
  sacrifice: 'ejibian_hidden_sacrifice',  // 献祭：玩家每 100 层盟约 → boss 生命 +1%
  purge: 'ejibian_hidden_purge',          // 诛伏赐死：所有玩家某个（同一个）盟约层数变 0（Match 侧）
  cannon: 'ejibian_hidden_cannon',        // 钢铁大炮：boss 防 +300%、攻 +200%、法抗 70
  dps: 'ejibian_hidden_dps',              // dps 检测器：每 50 s boss 回复 10% 最大生命
  puppet: 'ejibian_hidden_puppet',        // 傀儡把戏：血量降到 1% 时满血复活并强化（一次）
  random: 'ejibian_hidden_random',        // 脚填数值：boss 基础数值随机 50%–999%
});

export function install(battle) {
  // 幂等护栏（与 forge.js / jibian.js 同一个形状）：`DOMAIN_NAMES` 注册一次；若再被 `extraContent` 传入，
  // 第二份 install 会把 enemySpawn / damaged 钩子挂两次（敌人数值翻倍、羁绊加两遍）。
  if (battle._ejibianInstalled) return;
  battle._ejibianInstalled = true;
  const cards = cardsOf(battle);
  if (!cards.size) return;
  const has = (id) => cards.has(id);
  const mem = (e) => (e.mem || (e.mem = {}));
  /** 异戒神将：新怪进场时的初始化（安装段里赋值，出怪回调在它之后才可能触发）。 */
  let adaptInit = null;

  // ---------------------------------------------------------------------------------------------------------------
  // 萨卡兹巫术（史诗）：「所有敌人造成伤害时会携带此次伤害 10% 的凋亡损伤。」
  //   · 敌人打我方每一次 `hit` 之后，按**这一跳实际伤害**给目标补一笔凋亡元素损伤；
  //   · 元素损伤倍率 / 损伤抵抗 / 爆发冷却都由引擎自己算，所以「10%」是元素值的**基础量**；
  //   · 目标已被这一击打死时引擎自己会跳过（killing blow 的 rider 不填条）。领袖也算「所有敌人」。
  if (has('ejibian_sakaziwushu')) {
    const RATIO = 0.1;
    battle.on('hit', (ctx) => {
      const dmg = ctx && ctx.dmg;
      const src = (ctx && (ctx.credit ?? ctx.source)) || null;
      const t = ctx && ctx.target;
      if (!dmg || !src || !t) return;
      if (src.side !== 'enemy' || t.side !== 'ally') return;
      const amount = Number(dmg.amount) || 0;
      if (!(amount > 0)) return;
      try {
        battle.dealElementDamage({ source: src, target: t, element: 'apoptosis', amount: amount * RATIO });
      } catch { /* 目标已离场 / 数据缺元素表：跳过 */ }
    });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // 羁绊：同名敌人在场两只 → 双方 +50%，一只走了就散
  // ---------------------------------------------------------------------------------------------------------------
  const JIBAN = P + 'jiban';
  const live = new Map(); // 名字 → Set<敌人>
  const jibanRefresh = (name) => {
    const set = live.get(name);
    if (!set || !set.size) { live.delete(name); return; }
    const pair = set.size >= 2;
    for (const e of [...set]) {
      if (!pair || !e.alive) { if (e.findBuff && e.findBuff(JIBAN)) battle.removeBuff(e, JIBAN); continue; }
      if (!e.findBuff(JIBAN)) {
        passiveBuff(battle, e, JIBAN, { atkMul: 1.5, defMul: 1.5, hpMul: 1.5 });
        battle.fx('link', { x: e.x, y: e.y, id: e.id });
      }
    }
    // 注意：只有「一只都不剩」才清表 —— 剩一只时留着，后面再出同名怪还要跟它配对
  };
  const jibanDrop = (e) => {
    if (!e || !e.def) return;
    const name = e.def.name || e.defId;
    const set = live.get(name);
    if (!set) return;
    set.delete(e);
    jibanRefresh(name);
  };

  // =============================================================================================================
  // 隐秘惊变（boss 专属）—— 只在「隐秘核心」前抽到，全部围绕 boss。
  // =============================================================================================================

  /** 全场盟约层数之和（献祭用）。 */
  const totalLayers = () => {
    let n = 0;
    for (const ps of battle.players || []) {
      const bonds = (ps && ps.bonds) || {};
      for (const id of Object.keys(bonds)) n += Math.max(0, Number(bonds[id] && bonds[id].layers) || 0);
    }
    return n;
  };
  const liveBoss = () => (battle.enemies || []).find((e) => e && e.alive && isBoss(e)) || null;

  // 出怪结算（boss 出场时定数值）：priority 20，跑在原有 enemySpawn 之后，乘区才盖得住
  battle.on('enemySpawn', ({ enemy: e }) => {
    if (!e || !e.alive || !isBoss(e)) return;
    // 傀儡把戏换出来的新 boss：数值惊变不重复叠加
    if (battle._puppetSpawning) return;
    if (has(HIDDEN_CARDS.absolute)) {
      passiveBuff(battle, e, P + 'hidden:absolute', { hpMul: 11, atkMul: 2 });
      battle.fx('grow', { x: e.x, y: e.y, id: e.id });
    }
    if (has(HIDDEN_CARDS.cannon)) {
      // 法抗「变为 70」= 直接定基础值（不是乘区）
      pinBase(e, { res: 70 });
      passiveBuff(battle, e, P + 'hidden:cannon', { defMul: 4, atkMul: 3 });
      battle.fx('grow', { x: e.x, y: e.y, id: e.id });
    }
    if (has(HIDDEN_CARDS.sacrifice)) {
      const mul = 1 + Math.floor(totalLayers() / 100) * 0.01;
      passiveBuff(battle, e, P + 'hidden:sacrifice', { hpMul: mul });
    }
    if (has(HIDDEN_CARDS.random)) {
      // 0.3.3：battle.rng 就是 rng（createRng），同 seed 同结果
      const m = battle.rng.range(0.5, 9.99);
      passiveBuff(battle, e, P + 'hidden:random', { hpMul: m, atkMul: m, defMul: m });
      battle.fx('grow', { x: e.x, y: e.y, id: e.id });
    }
  }, { priority: 20 });

  // 甜美歌喉：每 15 游戏秒，全场干员吃一次神经损伤（数值 = 当前 boss 攻击的 30%）
  if (has(HIDDEN_CARDS.song)) {
    battle.every(15, () => {
      const boss = liveBoss();
      if (!boss) return;
      const amount = (Number(boss.s && boss.s.atk) || 0) * 0.3;
      if (!(amount > 0)) return;
      for (const op of battle.allyUnits || []) {
        if (!op || !op.alive || op.side !== 'ally' || op.kind !== 'op') continue;
        try { battle.dealElementDamage({ source: boss, target: op, element: 'neural', amount }); } catch { /* 目标离场 */ }
      }
    });
  }

  // dps 检测器：每 50 游戏秒，boss 回复 10% 最大生命
  if (has(HIDDEN_CARDS.dps)) {
    battle.every(50, () => {
      const boss = liveBoss();
      if (!boss) return;
      // 共享血池的 boss 由 Match 侧统一回血（battle._syncBossHp 每跳覆盖单位血量），这里 heal 会被抹掉。
      if (boss.bossPool) return;
      const heal = (Number(boss.s && boss.s.maxHp) || 0) * 0.1;
      if (heal > 0) battle.heal(boss, boss, heal, { self: true, tags: ['ejibian'] });
    });
  }

  // 傀儡把戏：血量掉到 1% 及以下 → 立刻换成另一只随机 boss 并恢复满血（一次）。
  //   真正 spawn 一只新 boss（同位置、继承血池），旧 boss 静默移除（不走 death / leak）；
  //   换 boss 期间给 battle 打标记，让本文件自己的 boss 数值惊变不要给新 boss 再叠一次。
  if (has(HIDDEN_CARDS.puppet)) {
    const swapBoss = (target) => {
      // 候选领袖：优先用 Match 随 flags 下发的完整表（战场数据可能被裁剪到"本场用到的敌人"）
      const raw = (battle.data && battle.data.raw && battle.data.raw.enemies) || {};
      const all = (battle.flags && Array.isArray(battle.flags.bossKeys) && battle.flags.bossKeys.length)
        ? battle.flags.bossKeys
        : Object.keys(raw).filter((k) => raw[k] && String(raw[k].rank || '').toUpperCase() === 'BOSS');
      const skip = new Set([target.defId, target.def && target.def.key, target.name]);
      const keys = all.filter((k) => !skip.has(k) && !skip.has('enemy_' + k));
      if (!keys.length) return false;
      const key = keys[Math.floor(battle.rng() * keys.length)];
      const pool = target.bossPool || null;
      const pos = [target.y, target.x];
      battle._puppetSpawning = true;
      let nb;
      try { nb = battle.spawnEnemy(key, { pos, tag: 'boss', mods: target.mods || undefined }); } finally { battle._puppetSpawning = false; }
      if (!nb) return false;
      if (pool) {
        // 共享血池：这刀伤害的记账可能在本回调之后才落账，所以回满要做两次（立即 + 下一帧补一次）
        nb.bossPool = pool;
        pool.hp = pool.maxHp;
        if (nb.base) { nb.base.maxHp = pool.maxHp; nb.markDirty(); }
        nb.hp = nb.s ? nb.s.maxHp : nb.hp;
      }
      // 静默移除旧 boss：不触发 death / leak，也不让它再被同步/计数
      target.alive = false;
      target.hp = 0;
      target.bossPool = null;
      battle.enemies = (battle.enemies || []).filter((x) => x !== target);
      battle.units = (battle.units || []).filter((x) => x !== target);
      battle._enemiesDirty = true;
      battle.fx('appear', { x: nb.x, y: nb.y, id: nb.id });
      return true;
    };
    let puppetUsed = false;
    battle.on('damaged', ({ target }) => {
      if (puppetUsed || !target || !target.alive || !isBoss(target)) return;
      const max = Number(target.s && target.s.maxHp) || 0;
      if (!(max > 0) || target.hp / max > 0.01) return;
      puppetUsed = true;
      const poolRef = target.bossPool || null;
      // 换 boss（等这一跳伤害的账记完），随后把共享血池补满 —— 几个 after 全部注册在外层。
      battle.after(0, () => { if (!swapBoss(target)) puppetUsed = false; });
      const fill = () => {
        if (!poolRef || !(poolRef.maxHp > 0)) return;
        poolRef.hp = poolRef.maxHp;
        const nb = (battle.enemies || []).find((x) => x && x.alive && isBoss(x));
        if (!nb) return;
        if (nb.base) { nb.base.maxHp = poolRef.maxHp; nb.markDirty(); }
        nb.hp = nb.s ? nb.s.maxHp : nb.hp;
      };
      battle.after(0.05, fill);
      battle.after(0.3, fill);
      battle.after(0.8, fill);
    });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // 出怪结算：priority 10 —— 在 enemies.js(100) / bosses.js(90) 的建怪之后跑，数值才盖得住
  // ---------------------------------------------------------------------------------------------------------------
  battle.on('enemySpawn', ({ enemy: e }) => {
    if (!e || !e.def) return;
    const boss = isBoss(e);

    // 真的假的（0.1%）：先摇，摇中就定值 1 并跳过其它数值惊变（否则乘区会把它乘回去）
    if (has('ejibian_zhendejiade') && battle.rng.chance(0.001)) {
      mem(e).ejibianFx = 'rainbow';
      pinBase(e, { atk: 1, def: 1, maxHp: 1 });
      battle.fx('appear', { x: e.x, y: e.y, id: e.id, jibianFx: 'rainbow' });
      return;
    }

    // 斗蛐蛐（10%）：复刻我方随机单位的数值（先复刻再吃下面的百分比）
    if (has('ejibian_douququ') && battle.rng.chance(0.1)) {
      const pool = (battle.allyUnits || []).filter((u) => u.alive && u.s);
      const src = pool.length ? battle.rng.pick(pool) : null;
      if (src) {
        mem(e).ejibianFx = 'golden';
        mem(e).ejibianCopy = { uid: src.id, name: src.def && src.def.name };
        pinBase(e, { atk: src.s.atk, def: src.s.def, maxHp: src.s.maxHp, res: src.s.res, aspd: src.s.aspd, bat: src.s.bat });
        battle.fx('goldenCopy', { x: e.x, y: e.y, id: e.id, src: src.id });
      }
    }

    // 强强 / 量变→质变 / 质变→量变：三项基础数值
    if (has('ejibian_qiangqiang')) { triple(battle, e, 'qiangqiang', 1.16); battle.fx('grow', { x: e.x, y: e.y, id: e.id }); }
    if (has('ejibian_liangbianzhibian')) triple(battle, e, 'liangbianzhibian', 0.4);
    // 2026-10-17（用户：质变→量变的数值增强从 40% 改成 30%）—— 原来写 1.32（名义 +40% 的旧值）。
    if (has('ejibian_zhibianliangbian')) triple(battle, e, 'zhibianliangbian', 1.30);

    // 搞定他们的头儿：领袖生命 −50%（领袖血池由 Match 记账），道中 +30%
    if (has('ejibian_gaodingtouer')) {
      if (boss) passiveBuff(battle, e, P + 'gaodingtouer:boss', { hpMul: 0.5 });
      else triple(battle, e, 'gaodingtouer:normal', 1.24);
    }

    // 急行军 / 先发制人 / 神威难藏泪
    if (has('ejibian_jixingjun')) passiveBuff(battle, e, P + 'jixingjun', { moveMul: 1.4 });
    if (has('ejibian_xianfazhiren')) passiveBuff(battle, e, P + 'xianfazhiren', { aspd: 90 });
    if (has('ejibian_shenweinancanglei')) passiveBuff(battle, e, P + 'shenweinancanglei', { dodgePhys: 0.1, dodgeArts: 0.1 });

    // 通行证：两层次数盾（absorbShields 认 shieldHits —— 一层吃掉一整次伤害）
    if (has('ejibian_tongxingzheng')) {
      battle.addBuff(e, { key: P + 'tongxingzheng', shieldHits: 2, persist: true, allowDead: true, refresh: 'replace' });
      battle.fx('shield', { x: e.x, y: e.y, id: e.id });
    }

    // 龙刃：领袖不受影响；其余近战伤害 +200%，本来就远程的直接失去远程攻击能力（flags.disarm）
    if (has('ejibian_longren') && !boss) {
      passiveBuff(battle, e, P + 'longren', { dmgDealtMul: 3 });
      if (isRanged(e) && canAttack(e)) passiveBuff(battle, e, P + 'longren:meleeOnly', {}, { flags: { disarm: true } });
    }

    // 羁绊：登记进同名表，凑够两只就一起加
    if (has('ejibian_jiban')) {
      const name = e.def.name || e.defId;
      if (!live.has(name)) live.set(name, new Set());
      live.get(name).add(e);
      jibanRefresh(name);
    }

    // 异戒神将：每次受到攻击 → 伤害减免 +0.025%
    if (adaptInit) adaptInit(e);
  }, { priority: 10 });

  // ---------------------------------------------------------------------------------------------------------------
  // 异戒神将（传说）：「每次受到攻击增加对应伤害减免 0.025%，上限 90%。」
  //   · 计数点 = `damaged`（每**结算一次伤害**派发一次）；MISS / 闪避 / 被次数盾吃掉的那次不算。
  //   · 减免按绝对值直译：减免 = min(0.9, 0.0025n) ⇒ dmgTakenMul = 1 − min(0.9, 0.0025n)
  //     （n = 3600 次时正好 90% 封顶；n = 360 时才 47.4% —— 参考包的注释写明这不是线性 0.9）。
  //   · 只在同一只怪自己身上累计；叠满 90% 时派发 fx `adapt` 并置 battle.yijieAdapted（Match 层播报）。
  // ---------------------------------------------------------------------------------------------------------------
  if (has('ejibian_yijieshenjiang')) {
    const KEY = P + 'yijieshenjiang';
    const HITS_FULL = 3600;                // 0.025% × 3600 = 90%（上限）
    adaptInit = (e) => {
      if (!e || !e.def) return;
      mem(e).yijieHits = 0;
      passiveBuff(battle, e, KEY, { dmgTakenMul: 1 });
    };
    battle.on('damaged', ({ target }) => {
      if (!target || target.side !== 'enemy' || !target.alive) return;
      const m = mem(target);
      const n = (m.yijieHits = (Number(m.yijieHits) || 0) + 1);
      const cut = Math.min(0.9, 0.00025 * n);
      const buff = target.findBuff && target.findBuff(KEY);
      if (buff && buff.mods) buff.mods.dmgTakenMul = Math.max(0.1, 1 - cut);
      if (typeof target.markDirty === 'function') target.markDirty();
      if (n === HITS_FULL) {
        battle.yijieAdapted = true;
        battle.fx('adapt', { x: target.x, y: target.y, id: target.id });
      }
    }, { priority: 10 });
  }

  if (has('ejibian_jiban')) {
    battle.on('death', ({ unit }) => jibanDrop(unit), { priority: 10 });
    battle.on('enemyLeak', ({ enemy }) => jibanDrop(enemy), { priority: 10 });
  }
}

/** 敌方惊变只在本模式里抽（其余模式池子为空），所以这里不做模式判断 —— 有卡才有事发生。 */
export function registerMeta() { /* 敌方惊变没有 prep 侧效果 */ }

// ---------------------------------------------------------------------------------------------------------------
// Match 侧：出怪表 / 波次（本文件只算，改写落在 match/waves.js 的 templateSpawns 与 bands/meta.js 的 duckGlobal）
//
// 抽到的卡在 Match.enemyJibianCards 里只增不减，所以「每回合」= 抽到之后的每一轮；Match 在 startRound 里用
// matchJibianPlan 算一份本轮的计划，两个 boss 半场共用，再交给 buildNormalWave / buildBossWave → templateSpawns：
//   * 量变→质变  出怪量 ×1.4      * 质变→量变  出怪量 ×0.6      * 丧尸围城 ×2
//   * 强行顶吗   ejibian_qiangxingdingma 所有怪同一时间进场
//   * 入职测试   ejibian_ruzhiceshi 每回合 15% 概率把这一轮的小怪全换成源石虫
//   * 谁选的鸭爵？？ ejibian_yajue 第 7/8 回合把盟约「神秘顾客」的替换概率拉满
// 15% 的摇号走 rng.state() 派生的独立流，既不消耗本轮的波次随机数，也让同一个 round 每次摇出同一个答案。

/** Match 侧惊变的卡 id（= 抽卡用的 effectId）。 */
export const MATCH_CARDS = Object.freeze({
  countUp: 'ejibian_liangbianzhibian',   // 量变→质变
  countDown: 'ejibian_zhibianliangbian', // 质变→量变
  sameTime: 'ejibian_qiangxingdingma',   // 强行顶吗
  slime: 'ejibian_ruzhiceshi',           // 入职测试
  duck: 'ejibian_yajue',                 // 谁选的鸭爵？？
  horde: 'ejibian_jiangshiweicheng',     // 丧尸围城：出怪量 +100%
});

/** 源石虫（入职测试把小怪换成它；enemies.json 的基础款）。 */
export const SLIME_KEY = 'enemy_1007_slime';
/** 入职测试每回合的触发概率（牌面「15% 的概率」）。 */
export const RUZHI_CHANCE = 0.15;
/** 入职测试把这一轮可替换的小怪折算成恰好 100 只（最大余数法，每组至少 1）。 */
export const RUZHI_SLIME_TOTAL = 100;
/**
 * 折算后单组的只数上限。牌面写死「100 只」，而前期回合常常只有一个可替换的地面组 —— 上限若用模板的 50，
 * 那种回合最多只出 50 只，与牌面不符，所以这里放到整轮的总数（100）。
 */
export const RUZHI_SLIME_GROUP_MAX = RUZHI_SLIME_TOTAL;
/** 出怪量乘区（牌面「增加 40%」/「减少 40%」）。 */
export const LIANGBIAN_COUNT_MUL = 1.4;
export const ZHIBIAN_COUNT_MUL = 0.6;
/** 丧尸围城（传奇）：出怪量 +100% ⇒ ×2，与量变/质变的乘区相乘。 */
export const HORDE_COUNT_MUL = 2;
/** 鸭爵「神秘顾客」被拉满的回合。 */
export const YAJUE_ROUNDS = Object.freeze([7, 8]);
/**
 * 天堂制造（稀有）：战斗阶段 −40s。数值是**游戏秒**（= 客户端倒计时看到的 20 个真实秒）。
 * HEAVEN_MIN_LIMIT_GAME_S：时限下限 —— 前几轮只有 130~150 游戏秒，减 80 会排不下出怪，给个保底。
 */
export const HEAVEN_CUT_GAME_S = 80;
export const HEAVEN_MIN_LIMIT_GAME_S = 20;

// ---------------------------------------------------------------------------------------------------------------
// 入职测试「100 只加强版源石虫」的折算（牌面「接下来的每回合都有 15% 的概率使所有小怪变成 100 只加强版源石虫」，
// 隐藏说明「源石虫的数值按变之前的怪来」）。算法写在本文件（纯函数，可直接测），改写发生在 match/waves.js 的
// applyJibianPlan → applyRuzhiSlime（出怪表只在波浪侧）。
// ---------------------------------------------------------------------------------------------------------------

/** spawn 的 key（模板造出来的 spec 用 enemyKey；测试 / 插件可能写 key）。 */
function spawnKeyOf(s) {
  if (!s || typeof s !== 'object') return null;
  if (typeof s.enemyKey === 'string') return s.enemyKey;
  if (typeof s.key === 'string') return s.key;
  return null;
}

/** 写回 spawn 的 key（两个字段都在的 spec 两个都写，避免下游读到旧值）。 */
function setSpawnKey(s, key) {
  let wrote = false;
  if (typeof s.enemyKey === 'string') { s.enemyKey = key; wrote = true; }
  if (typeof s.key === 'string') { s.key = key; wrote = true; }
  if (!wrote) s.enemyKey = key;
}

/**
 * 能不能被「入职测试」换成源石虫：领袖 / 部位 / 不计数单位（器物一类）/ 飞行单位都不换。
 * 飞行单位换不了 —— 源石虫是地面单位，换完与 FLY 路线对不上（和占位符「类别不符就不出」同一个道理）。
 */
function ruzhiEligible(s) {
  if (!s || !spawnKeyOf(s)) return false;
  if (s.tag === 'boss' || s.tag === 'part' || s.tag === 'duck') return false;
  if (s.countInTotal === false) return false;
  if (s.preview && s.preview.fly === true) return false;
  return true;
}

/** spawn 的检疫型（联防按它分流泄漏怪）：只认地面 N / E。 */
const spawnSlot = (elite) => (elite ? 'E' : 'N');

/** 记录的 rank（大写；查不到记录按 NORMAL）。 */
const rankOf = (gd, key) => {
  const e = gd && typeof gd.enemy === 'function' ? gd.enemy(key) : null;
  return String((e && e.rank) || 'NORMAL').toUpperCase();
};

/**
 * 本轮「入职测试」的只数分配（纯函数）：`spawns` 下标 → 折算后的只数。
 *
 * 口径：牌面是「所有小怪变成 100 只」⇒ **整轮合计 100 只**。飞行单位换不了源石虫，但它们本来就是这一轮的小怪，
 * 所以先扣掉它们的原始只数（`100 − 飞行只数`），剩下的按各组**原始**只数比例用最大余数法摊给可替换的组，
 * 每组至少 1、至多 `groupMax`（默认 100：前期回合可能只有一组，也要能凑满牌面的数）。
 * 不用 rng —— 同一份出怪表永远折出同一组数（两个半场 / 预览与实际战斗一致）。
 * 合计：正常 = `want`；唯一例外是「可替换组数 > want」（例如 5 个组各 1 只 + 96 只飞行）—— 每组保底 1 只退不回去，
 * 这时合计 = 组数（真实模板里组数 ≤ 5、飞行占不到这个比例，实际不可达；括号里如实写，别信「恒等于」）。
 * @param {any[]} spawns @param {{ total?: number, groupMax?: number }} [opts]
 * @returns {Map<number, number>|null} null = 没有可替换的组（或总数已被飞行单位占满）
 */
export function ruzhiSpawnCounts(spawns, { total = RUZHI_SLIME_TOTAL, groupMax = RUZHI_SLIME_GROUP_MAX } = {}) {
  if (!Array.isArray(spawns) || !spawns.length) return null;
  const elig = [];
  let flyN = 0;
  for (let i = 0; i < spawns.length; i++) {
    const s = spawns[i];
    if (!s || !spawnKeyOf(s)) continue;
    const n = Math.max(1, Math.floor(Number(s.count) || 1));
    if (ruzhiEligible(s)) { elig.push({ i, n }); continue; }
    // 不替换但占预算的只有飞行小怪（领袖 / 部位 / 器物不是「这一轮的小怪」，不占 100 的预算）
    if (s.tag !== 'boss' && s.tag !== 'part' && s.countInTotal !== false && s.preview && s.preview.fly === true) flyN += n;
  }
  const want = Math.max(0, Math.floor(Number(total) || 0) - flyN);
  const cap = Math.max(1, Math.floor(Number(groupMax) || 1));
  if (!elig.length || !(want > 0)) return null;
  const groundN = elig.reduce((a, e) => a + e.n, 0);
  if (!(groundN > 0)) return null;
  const raw = elig.map((e) => (e.n * want) / groundN);
  const got = raw.map((v) => Math.max(1, Math.min(cap, Math.floor(v))));
  let rest = want - got.reduce((a, b) => a + b, 0);
  // 余数先按小数部分从大到小补（不越过单组上限）
  const order = raw.map((v, k) => ({ k, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac || a.k - b.k);
  for (const o of order) { if (rest <= 0) break; if (got[o.k] >= cap) continue; got[o.k] += 1; rest -= 1; }
  // 「每组至少 1」可能把余量吃掉：再补到还有余量的组上；仍然超了就从上限组退。
  // 合计 = want；**除非**「组数 > want」（每组保底 1 退不回去 ⇒ 合计 = 组数，见上面 doc 的例外说明）。
  let guard = 0;
  while (rest > 0 && guard++ < 1000) { // loop-cap: 差额 ≤ want ≤ 100
    let best = -1;
    for (let k = 0; k < got.length; k++) if (got[k] < cap && (best < 0 || got[k] > got[best])) best = k;
    if (best < 0) break;
    got[best] += 1; rest -= 1;
  }
  guard = 0;
  while (rest < 0 && guard++ < 1000) { // loop-cap: 差额 ≤ want ≤ 100
    let best = -1;
    for (let k = 0; k < got.length; k++) if (got[k] > 1 && (best < 0 || got[k] > got[best])) best = k;
    if (best < 0) break;
    got[best] -= 1; rest += 1;
  }
  const out = new Map();
  elig.forEach((e, k) => out.set(e.i, got[k]));
  return out;
}

/** enemies.json 的原始记录把数值挂在 `stats` 下（gamedata `enemy()` = raw.enemies[key]）。 */
const statsOf = (e) => (e && e.stats && typeof e.stats === 'object' ? e.stats : e);
function statNum(st, keys) {
  for (const k of keys) { const v = Number(st && st[k]); if (Number.isFinite(v)) return v; }
  return NaN;
}

/**
 * 「源石虫的数值按变之前的怪来」在本仓的落地：把原怪的基础数值折成 spawn 的 mods 乘区（在 `roundMods(scale)` 之前
 * 乘进去，最终 = 原怪数值 × 本轮成长）。
 * [ASSUMED: 只继承能继承的那几项] sim/battle/spawns.js 只认 mods（hpMul / atkMul / defMul / resMul / speedMul /
 * aspdAdd），没有「逐 spawn 覆盖 def」的通道 ⇒ 攻速（bat）、阻挡数、攻击距离、质量、lpr、dmgType 仍是源石虫自己的；
 * 原怪的 def / res 为 0 时（多数小怪就是 0）比例无意义，也保持源石虫的值。参考包的 `spec.stats` 通道要在
 * `sim/battle/spawns.js` 的 `_queueSpawn` + `spawnEnemy` 上补，属于本卡之外的另一处改动（见审计文档）。
 * @param {any} gd @param {string} fromKey 变之前的怪 @param {object|null} base 原 mods
 * @returns {object|null} null = 数据里查不到（不改）
 */
export function ruzhiSlimeMods(gd, fromKey, base = null) {
  if (!gd || typeof gd.enemy !== 'function' || typeof fromKey !== 'string') return null;
  const from = gd.enemy(fromKey);
  const to = gd.enemy(SLIME_KEY);
  if (!from || !to) return null;
  const fs = statsOf(from), ts = statsOf(to);
  const mods = { ...(base && typeof base === 'object' ? base : {}) };
  const mul = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0 ? a / b : null);
  const push = (k, r) => { if (r && Math.abs(r - 1) > 1e-9) mods[k] = (Number(mods[k]) || 1) * r; };
  push('hpMul', mul(statNum(fs, ['maxHp', 'hp']), statNum(ts, ['maxHp', 'hp'])));
  push('atkMul', mul(statNum(fs, ['atk']), statNum(ts, ['atk'])));
  push('speedMul', mul(statNum(fs, ['moveSpeed', 'spd']), statNum(ts, ['moveSpeed', 'spd'])));
  const dAspd = statNum(fs, ['aspd', 'attackSpeed']) - statNum(ts, ['aspd', 'attackSpeed']);
  if (Number.isFinite(dAspd) && Math.abs(dAspd) > 1e-9) mods.aspdAdd = (Number(mods.aspdAdd) || 0) + dAspd;
  return mods;
}

/**
 * 把这一轮可替换的小怪换成源石虫（就地改写 `spawns`；`match/waves.js:applyJibianPlan` 在数量乘区**之前**调用）：
 *   ① key → `SLIME_KEY`；② 只数 = `ruzhiSpawnCounts` 的折算（整轮合计 100），间隔按**折后**只数重算并把末只压回
 *   这一组原本的出完时刻（业主：「所有的怪出完的时间都要跟原本保持一致」）；③ 数值按 `ruzhiSlimeMods` 继承原怪；
 *   ④ 打 `slimeFixed`：已折好的组不再吃量变→质变 / 质变→量变的乘区（否则 100 会被乘成 140 / 60）。
 * @returns {number} 被替换的组数
 */
export function applyRuzhiSlime(gd, spawns) {
  if (!Array.isArray(spawns) || !spawns.length) return 0;
  // 数据里没有源石虫记录：整条不改（与「key 不存在就不出」同一个保守口径）
  if (gd && typeof gd.enemy === 'function' && !gd.enemy(SLIME_KEY)) return 0;
  const counts = ruzhiSpawnCounts(spawns);
  let n = 0;
  for (let i = 0; i < spawns.length; i++) {
    const s = spawns[i];
    if (!ruzhiEligible(s)) continue;
    const mods = ruzhiSlimeMods(gd, spawnKeyOf(s), s.mods);
    const want = counts ? counts.get(i) : null;
    if (Number.isInteger(want) && want > 0) {
      const time = Math.max(0, Number(s.time) || 0);
      const count0 = Math.max(1, Math.floor(Number(s.count) || 1));
      // 这一组原本的「末只时刻」：折完之后末只要压回它之内，出完时间才与变之前一致
      const end = time + Math.max(0, count0 - 1) * Math.max(0, Number(s.interval) || 0);
      s.count = want;
      s.interval = want > 1 ? Math.max(0, end - time) / (want - 1) : 0;
    }
    setSpawnKey(s, SLIME_KEY);
    if (mods) s.mods = { ...mods, slot: spawnSlot(rankOf(gd, SLIME_KEY) !== 'NORMAL') };
    s.slimeFixed = true;
    if (s.preview && typeof s.preview === 'object') {
      s.preview = { ...s.preview, fly: false, boss: false, elite: rankOf(gd, SLIME_KEY) !== 'NORMAL' };
    }
    n++;
  }
  return n;
}

/** 卡 id 集合（Set / 数组 / 单张卡的字符串都收）。 */
function cardSet(cards) {
  if (cards instanceof Set) return cards;
  const list = Array.isArray(cards) ? cards : cards ? [cards] : [];
  return new Set(list.filter((x) => typeof x === 'string' && x));
}

/**
 * 一轮抽签（0..1）。同一个 rng 状态 + 同一个 round ⇒ 同一个结果：摇号流由 `rng.state()` 派生，不动主流的随机数
 * 序列，所以两个半场 / 预览与实际战斗不会摇出两个答案。没有 rng 时返回 1（不触发，保守）。
 */
export function jibianRoll(rng, round, tag = 'ruzhiceshi') {
  const seed = rng && typeof rng.state === 'function' ? deriveSeed(rng.state(), `jibian:${tag}:${round}`) : null;
  const r = seed == null ? (typeof rng === 'function' ? rng : null) : createRng(seed);
  return r ? r() : 1;
}

/**
 * 本轮匹配「天堂制造」的战斗时限（游戏秒）。没这张卡 = 原值；有 = 减 80 游戏秒，并不低于保底。
 * @param {{ flags?: { enemyJibian?: any } }} battle
 * @param {number} base 原时限（游戏秒）
 */
export function heavenTimeLimit(battle, base) {
  const b = Number(base);
  if (!Number.isFinite(b) || b <= 0) return base;
  if (!cardsOf(battle).has('ejibian_tiantangzhizao')) return b;
  return Math.max(HEAVEN_MIN_LIMIT_GAME_S, b - HEAVEN_CUT_GAME_S);
}

/**
 * 本轮 Match 侧的出怪改动（null = 没有要改的，waves.js 走原来的路）。
 * @param {Function|null} rng 波次随机数流（Match.rngWaves）
 * @param {number} round 本轮回合数
 * @param {Set<string>|string[]|null} cards Match.enemyJibianCards
 * @returns {null | { countMul: number, sameTime: boolean, slime: boolean }}
 */
export function matchJibianPlan(rng, round, cards) {
  const has = cardSet(cards);
  if (!has.size) return null;
  const countMul = (has.has(MATCH_CARDS.countUp) ? LIANGBIAN_COUNT_MUL : 1)
    * (has.has(MATCH_CARDS.countDown) ? ZHIBIAN_COUNT_MUL : 1)
    * (has.has(MATCH_CARDS.horde) ? HORDE_COUNT_MUL : 1);
  const sameTime = has.has(MATCH_CARDS.sameTime);
  const slime = has.has(MATCH_CARDS.slime) && jibianRoll(rng, round) < RUZHI_CHANCE;
  if (countMul === 1 && !sameTime && !slime) return null;
  return { countMul, sameTime, slime };
}

// ---------------------------------------------------------------------------------------------------------------
// 鸭爵「神秘顾客」：盟约 band_ducklord 的 bb（`round_start_all_player_change_enemy_2`）。卡「谁选的鸭爵？？」不读
// 玩家有没有拿这个盟约 —— 牌面只说「第 7、8 回合时，所有小怪会 100% 触发鸭爵的效果」（"谁选的鸭爵？？"本身就是
// 没人选也要出鸭爵的梗），所以参数取自官方 bb、由本文件算，改写落在 match/waves.js:applyYajue。
// ---------------------------------------------------------------------------------------------------------------

/** 鸭爵盟约的 bandId（data/bands.json 的记录，也是 content/bands/meta.js DUCK_BAND）。 */
export const DUCK_BAND_ID = 'band_ducklord';
/** 鸭爵盟约里「部分敌人替换」那条 bb 的 key（content/bands/meta.js duckParams 读同一个）。 */
export const DUCK_PARAM_KEY = 'round_start_all_player_change_enemy_2';
/** 「击倒这些敌人者获得1资金奖励」——与 content/bands/meta.js DUCK_COINS 同值（那是战斗侧，这边是出怪表）。 */
export const DUCK_BOUNTY_COINS = 1;

/**
 * 鸭爵盟约的官方 bb 参数（`{ ...bb, ...bbStr }`，含 `min` / `max` / `minweight` / `maxweight` / `enemylist`）。
 * content/bands/meta.js 的 `duckParams()` 走 `gameData()` 单例，这边要能拿任意 gd（预览 / 测试）所以重读一次
 * 同一份记录；查不到时返回 null（后续整条不动）。
 * @param {any} gd
 * @returns {object|null}
 */
export function duckParamsOf(gd) {
  if (!gd || typeof gd.band !== 'function') return null;
  const rec = gd.band(DUCK_BAND_ID);
  return rec ? buffParams(rec, DUCK_PARAM_KEY) : null;
}

/**
 * 鸭爵那四只（enemylist：鸭爵 / 高普尼克 / 流泪小子 / 圆仔），只留数据里真有的 key。
 * @param {any} gd @returns {string[]}
 */
export function duckEnemyKeys(gd) {
  const p = duckParamsOf(gd);
  if (!p || typeof p.enemylist !== 'string') return [];
  const out = [];
  for (const k of p.enemylist.split(',')) {
    const id = k.trim();
    if (!id || out.includes(id)) continue;
    if (gd && typeof gd.enemy === 'function' && !gd.enemy(id)) continue;
    out.push(id);
  }
  return out;
}

/**
 * 鸭爵「神秘顾客」的参数调整：第 7/8 回合且场上有这张惊变时，替换「概率」拉满 —— 权重窗口放到整轮
 * （minweight 0 → maxweight 1），并且替换全部候选（`replaceAll`，由 match/waves.js:applyYajue 读取）。
 * [ASSUMED] 牌面只说「概率提升至 100%」：官方 bb 里称得上「概率」的只有 minweight/maxweight 这一段。
 * 运行时消费点：match/waves.js:applyYajue（buildNormalWave / buildBossWave 里调用）。
 * @param {object} p 官方 bb 参数（本文件 duckParamsOf / content/bands/meta.js duckParams()）
 * @param {{ round: number, cards: Set<string>|string[]|null }} opts
 */
export function jibianDuckParams(p, { round, cards } = {}) {
  if (!p) return p;
  if (!YAJUE_ROUNDS.includes(round)) return p;
  if (!cardSet(cards).has(MATCH_CARDS.duck)) return p;
  const lo = Math.max(0, Math.floor(Number(p.min) || 0));
  const hi = Math.max(lo, Math.floor(Number(p.max) || lo));
  return { ...p, min: hi, max: hi, minweight: 0, maxweight: 1, replaceAll: true };
}

/** 潘多拉·敌（隐秘）：再发几个敌方惊变、抽中隐秘池的概率。 */
const PANDORA_ID = 'ejibian_hidden_pandora';
const PANDORA_COUNT = 3;
const PANDORA_HIDDEN_CHANCE = 0.0799;

/**
 * 隐秘惊变的全 10 张 id —— data 的 `modes.*.enemyJibian.hidden.pool` 就是这 10 个（9 张 HIDDEN_CARDS + 潘多拉·敌）。
 * 导出给测试对表用（`test/content/zj-fix-enemy.test.js`），改动这张表必须同步数据与读取点。
 */
export const HIDDEN_CARD_IDS = Object.freeze([...Object.values(HIDDEN_CARDS), PANDORA_ID]);

/**
 * 隐秘惊变的 **Match 侧**结算（抽到即发生，作用于玩家的盟约层数）：
 *   · 打个响指：所有玩家的所有盟约层数 ×0.5（向下取整）
 *   · 诛伏赐死：**随机抽一个**全场有人持有的盟约，把所有玩家在该盟约上的层数清零（全场同一个）
 *   · 潘多拉·敌：随机再给 3 个敌方惊变（7.99% 抽隐秘池），全部写进 `enemyJibianCards` / `enemyJibianList`，从那场
 *     战斗起生效（applyPandoraCards）
 * 随机流用 `deriveSeed(match.seed, 'hiddenPurge')` / `'hiddenPandora'` 的独立流：不消耗 rngDraft / rngWaves，同一 seed 可复现。
 * @param {any} match @param {string[]} ids 抽到的卡 id
 */
export function applyHiddenMatchCards(match, ids) {
  if (!match || !Array.isArray(ids) || !ids.length) return;
  const set = new Set(ids);
  const players = match.players ? [...match.players.values()] : [];
  if (set.has('ejibian_hidden_snap')) {
    for (const ps of players) {
      if (!ps || !ps.layers) continue;
      for (const id of Object.keys(ps.layers)) {
        const v = Math.max(0, Math.floor((Number(ps.layers[id]) || 0) * 0.5));
        try { ps.setLayers(id, v, { reason: 'ejibian' }); } catch { ps.layers[id] = v; }
      }
    }
  }
  if (set.has('ejibian_hidden_purge')) {
    const totals = new Map();
    for (const ps of players) {
      for (const [id, v] of Object.entries((ps && ps.layers) || {})) totals.set(id, (totals.get(id) || 0) + Math.max(0, Number(v) || 0));
    }
    // 候选只取场上真的有人持有的（总和 > 0），排序后按派生随机流抽一个 —— 全场同一个盟约。
    const candidates = [...totals.entries()].filter(([, v]) => v > 0).map(([id]) => id).sort();
    if (candidates.length) {
      const rng = match._purgeRng || (match._purgeRng = createRng(deriveSeed(Number.isFinite(match.seed) ? match.seed : 1, 'hiddenPurge')));
      const r = typeof rng === 'function' ? rng() : 0;   // 无 rng 时取第 0 个（确定性；参考包此处有 Math.random 兜底）
      const idx = Math.min(candidates.length - 1, Math.floor(Math.max(0, Math.min(0.999999, Number(r) || 0)) * candidates.length));
      const pick = candidates[idx];
      if (pick) {
        for (const ps of players) {
          if (!ps || !ps.layers || !(Number(ps.layers[pick]) > 0)) continue;
          try { ps.setLayers(pick, 0, { reason: 'ejibian' }); } catch { ps.layers[pick] = 0; }
        }
      }
    }
  }
  if (set.has(PANDORA_ID)) applyPandoraCards(match);
}

/**
 * 潘多拉·敌 `ejibian_hidden_pandora` 的落点（audit R15 5.2：这张卡此前全仓没有引用）：
 * 牌面「随机获得 3 个敌方惊变，7.99% 为隐秘惊变」。这里抽 3 张**不重复**、且不与本局已在生效的敌方惊变重复的卡
 * （7.99% 的那一次改从 `enemyJibian().hidden.pool` 抽），按抽卡的同一形状 append 到 `match.enemyJibianCards` 与
 * `match.enemyJibianList`（`hidden: true`，已选惊变面板按它分组）——于是 R15 那场战斗的 `flags.enemyJibian`、
 * `matchJibianPlan`（出怪量/同时出怪/入质测试）与面板都立刻看到这 3 张。
 *
 * 随机流：`deriveSeed(match.seed, 'hiddenPandora')` 的**独立**流（不用 rngWaves / rngDraft），同一 seed 两次结果相同，
 * 也不推动波次与草稿的随机序列。**不递归**：这 3 张自己的 Match 侧效果不在这里结算（防自激，见下）。
 * [ASSUMED] 抽到的卡里若含 打个响指 / 诛伏赐死，它们的**整备侧**效果**不**在抽取瞬间生效（当前口径：只有保底那张在
 * 抽取瞬间生效，见 phases.js drawHiddenJibian）；牌面没有把这一点说清，业主若要「抽到即生效」再改这里。
 * 幂等：每局最多发一次（`match._hiddenPandoraDone`），重放 / 补推视图都不会重复发牌。
 * @param {any} match
 */
function applyPandoraCards(match) {
  if (match._hiddenPandoraDone) return;
  const gd = match.gd;
  const ej = gd && typeof gd.enemyJibian === 'function' ? gd.enemyJibian() : null;
  if (!ej || !Array.isArray(ej.pool) || !ej.pool.length) return;
  match._hiddenPandoraDone = true;
  const rng = match._pandoraRng
    || (match._pandoraRng = createRng(deriveSeed(Number.isFinite(match.seed) ? match.seed : 1, 'hiddenPandora')));
  const hiddenPool = ej.hidden && ej.hidden.enabled !== false && Array.isArray(ej.hidden.pool) ? ej.hidden.pool : [];
  if (!Array.isArray(match.enemyJibianCards)) match.enemyJibianCards = [];
  if (!Array.isArray(match.enemyJibianList)) match.enemyJibianList = [];
  const inForce = new Set(match.enemyJibianCards);
  const idOf = (c) => (c && (c.effectId || c.id || c.key)) || null;
  // 潘多拉自己不再入池：它没有可递归结算的 Match 侧效果，抽到只会是一张什么都不做的空卡
  const pickable = (list) => list.filter((c) => { const id = idOf(c); return !!id && id !== PANDORA_ID && !inForce.has(id); });
  for (let i = 0; i < PANDORA_COUNT; i++) { // loop-cap: PANDORA_COUNT = 3
    const useHidden = hiddenPool.length > 0 && rng() < PANDORA_HIDDEN_CHANCE;
    // 隐秘池（除潘多拉自己）抽空时退回普通池：牌面承诺「3 个」，不该因为池子被排除光而少发
    const pool = pickable(useHidden ? hiddenPool : ej.pool);
    const list = pool.length ? pool : pickable(ej.pool);
    if (!list.length) continue;
    const pick = list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
    const id = idOf(pick);
    if (!id) continue;
    inForce.add(id);
    match.enemyJibianCards.push(id);
    match.enemyJibianList.push({
      round: Number(match.round) || 0, id, name: pick.name || null, desc: pick.desc || null,
      rarity: pick.rarity || null, hidden: true,
      ...(pick.flavor ? { flavor: pick.flavor } : null),
    });
  }
}
