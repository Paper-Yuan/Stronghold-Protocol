import { P } from './cash.js';
import { directMods, activeBondIds, bondLayers, passiveBuff, playerOps, isMember, gainLayers } from '../support/index.js';
import { activeBonds } from '../jibianBonds.js';
import { spawnYanyou } from '../tokens.js';
import { installJibianBonds, setVisScalePart, BOND_ATTR } from './bonds.js';
import { installEnemyAuras, chilled, enemyOwner, inBaseRange } from './enemy.js';
import { GEO } from '../../../../shared/constants.js';
import { jibianGarrisonExtra } from './cards.js';
import { weaknessRetype, addShieldLayer } from '../items/battle.js';
import { periodicDamage } from '../../attack.js';

/** Effect id of a `jibian:<id>` ref key (null for anything else). */
const idOf = (key) => (typeof key === 'string' && key.startsWith(P) ? key.slice(P.length) || null : null);

/**
 * Every player's picked 惊变 cards: pid → Map(effectId → times picked). Re-picking the same card stacks (each pick is
 * its own ref), so the counts drive how many times a card's effect applies. 羁绊 progress uses the SET of ids, so a
 * duplicate never advances a bond (test/content/jibian-bonds.test.js).
 */
export function picksOf(battle) {
  const out = new Map();
  for (const ps of (battle && battle.players) || []) {
    const m = new Map();
    for (const ref of ps.playerEffects || []) {
      const id = idOf(ref && ref.key);
      if (id) m.set(id, (m.get(id) ?? 0) + 1);
    }
    if (m.size) out.set(ps.playerId, m);
  }
  return out;
}

/** Does player `pid` hold 惊变卡 `effectId`? (battle side; playerEffects carry the key `jibian:<effectId>`.) */
export function hasJibian(battle, pid, effectId) {
  if (pid == null || !effectId) return false;
  for (const ps of (battle && battle.players) || []) {
    if (!ps || ps.playerId !== pid) continue;
    for (const ref of ps.playerEffects || []) if (ref && ref.key === `jibian:${effectId}`) return true;
  }
  return false;
}

/** Refs that target ONE named piece: key `effect:jibian:<id>`, `params.uid` = the piece's uid (超大杯). */
function scopedRefs(battle) {
  const out = [];
  for (const ps of (battle && battle.players) || []) {
    for (const ref of ps.playerEffects || []) {
      if (ref && typeof ref.key === 'string' && ref.key.startsWith('effect:' + P)) out.push({ id: ref.key.slice(('effect:' + P).length), params: ref.params || {} });
    }
  }
  return out;
}

/** Refs of ONE 惊变 id whose numbers live in the ref's own `params` (金酒之杯): pid → params[]. */
function refParamsOf(battle, id) {
  const out = new Map();
  for (const ps of (battle && battle.players) || []) {
    const list = [];
    for (const ref of ps.playerEffects || []) {
      if (idOf(ref && ref.key) !== id) continue;
      list.push(ref && ref.params && typeof ref.params === 'object' ? ref.params : {});
    }
    if (list.length) out.set(ps.playerId, list);
  }
  return out;
}

/**
 * 金酒之杯的「所有我方单位」：该玩家场上存活的全部我方单位 —— 干员、召唤物与装置/道具单位（用户 2026-10-13 口径）。
 * 不能用 playerOps()（只收 kind === 'op'）也不能用 battle.allies()（排除 device）。
 */
function ownUnits(battle, pid) {
  const out = [];
  for (const u of (battle && battle.allyUnits) || []) {
    if (!u || u.side !== 'ally' || u.ownerId !== pid) continue;
    if (u.removed || !u.alive || !u.deployed) continue;
    out.push(u);
  }
  return out;
}

/** Operator mods a card puts on EVERY own operator, as a function of how many times it was picked. */
const OP_PASSIVES = [
  ['jibian_qiangqiang', (n) => directMods({ atk: 0.15 * n, def: 0.15 * n, hp: 0.15 * n })],
  ['jibian_daoqiangburu', (n) => directMods({ def: 0.5 * n })],
  ['jibian_moshubiaoyan', (n) => ({ aspd: 70 * n })],
  ['jibian_xunhuanwangfu', (n) => ({ spRecoveryFlat: 1.2 * n })],
  // 玻璃大炮：攻击力 +100%、最高生命 −60%（同为加算区，不会把生命打成负数）
  ['jibian_bolidapao', (n) => directMods({ atk: 1 * n, hp: -0.6 * n })],
];

// =====================================================================================================================
// battle side

/**
 * 火力不足恐惧症（稀有）：你的所有干员开启技能后子弹数翻倍（只作用于 `skill.kind === 'ammo'`）。
 * 优先级 -20：比拉特兰盟约的 +N%（-10）更晚结算，所以是"先算盟约加成、再整体翻倍"。
 */
export function doubleAmmoForJibian(_battle, unit, skill) {
  if (!unit || unit.side !== 'ally') return 0;
  if (!skill || skill.kind !== 'ammo' || !(skill.ammoLeft > 0)) return skill ? skill.ammoLeft || 0 : 0;
  // 同一次技能开启只翻一次；skillEnd 时复位。
  if (skill.jibianHuoliDone) return skill.ammoLeft;
  skill.jibianHuoliDone = true;
  const n = skill.ammoLeft * 2;
  if (!Number.isFinite(n) || n <= skill.ammoLeft) return skill.ammoLeft;
  skill.ammoLeft = n;
  if (Number.isFinite(skill.ammoMax) && skill.ammoMax > 0) skill.ammoMax = Math.max(skill.ammoMax, n);
  return n;
}

/**
 * 出老千（羁绊）在**战斗内**是否激活：任意玩家的 picks 里凑够 cheat 的成员。
 * （卡面不写这条 —— owner 要求「不用写明」。）
 */
function cheatPicks(battle) {
  try {
    const picks = picksOf(battle);
    const owned = new Set();
    for (const ids of picks.values()) for (const id of ids.keys()) owned.add(id);
    return activeBonds(owned).some((a) => a.def.id === 'cheat');
  } catch { return false; }
}

/** 心之钢的体型倍率：每 10000 最大生命 +3%，上限 +30%（纯视觉）。 */
export function heartsteelScale(maxHp) {
  const hp = Number(maxHp) || 0;
  if (!(hp > 0)) return 1;
  return 1 + Math.min(0.3, Math.floor(hp / 10000) * 0.03);
}

export function install(battle) {
  // 幂等护栏（与 forge.js 同一个形状）：`DOMAIN_NAMES` 已经注册了 'jibian'，若某个调用方又把它塞进
  // `extraContent`（测试 / 插件），第二个 install 会把 hit / attack / kill 这些钩子挂两次 —— 静默的数值翻倍。
  if (battle._jibianInstalled) return;
  battle._jibianInstalled = true;
  const picks = picksOf(battle);
  const scoped = scopedRefs(battle);
  // 金酒之杯的数值不在 picks 里（params：整备阶段结束时由 prep 侧写进 ref），单独取一份
  const cup = refParamsOf(battle, 'jibian_jinjiuzhibei');
  if (!picks.size && !scoped.length && !cup.size) return;
  const count = (pid, id) => (pid == null ? 0 : picks.get(pid)?.get(id) ?? 0);
  const has = (id) => { for (const m of picks.values()) if (m.has(id)) return true; return false; };

  // 龙的传人（传说，owner 2026-10-24）：「炎」盟约不再生成炎佑，改为每 1000 层任意盟约召唤一只炎佑
  //   （攻击力 / 生命值 = 场上该玩家所有干员总和的 30%，上限 9 只）。
  const LONGDE = 'jibian_longdechuanren';
  if (has(LONGDE)) {
    battle.on('battleStart', () => {
      for (const ps of battle.players || []) {
        const pid = ps.playerId;
        if (!count(pid, LONGDE)) continue;
        let layers = 0;
        for (const id of activeBondIds(battle, pid) || []) layers += bondLayers(battle, pid, id);
        const n = Math.min(9, Math.floor(layers / 1000));
        if (n <= 0) continue;
        const ops = (battle.allyUnits || []).filter((u) => u && u.alive && u.side === 'ally' && u.kind === 'op' && u.ownerId === pid);
        if (!ops.length) continue;
        let atk = 0, hp = 0;
        for (const u of ops) { atk += Number(u.s && u.s.atk) || 0; hp += Number(u.s && u.s.maxHp) || 0; }
        if (!(atk > 0) || !(hp > 0)) continue;
        const share = 0.3;
        // 0.3.3 spawnYanyou(battle, playerId, { atk, hp, atkMul, dmgTakenMul, count })：`limit` / `spread` 已由数据
        // 记录自己的 deployLimit 决定，参考包多传的两个键在这里被忽略（等价）。
        const out = spawnYanyou(battle, pid, { atk: atk * share, hp: hp * share, count: n, atkMul: 1, dmgTakenMul: 1 });
        for (const y of out) y.mem.bondYan = true;
      }
    }, { priority: 6 });
  }

  // 回归基本功（传说，owner 2026-10-20）：不再自动回复技力（spRecoveryMul 0），攻击力提升 1000%（atkPct 10 = ×11）。
  if (has('jibian_jibengong')) {
    const KEY = 'jibian:jibengong';
    const apply = (u) => {
      if (!u || u.side !== 'ally') return;
      try { battle.addBuff(u, { key: KEY, mods: { atkPct: 10, spRecoveryMul: 0 } }); } catch { /* 不影响对局 */ }
    };
    battle.on('battleStart', () => { for (const u of battle.allies()) apply(u); }, { priority: 10 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
  }

  // 六眼（传说）：「你的所有干员技力消耗-90%」= spCostMul 0.1（技力公式 floor(base × mul + flat)）。
  if (has('jibian_liuyan')) {
    const cheap = (u) => {
      if (!u || u.side !== 'ally') return;
      if (u.skill && !u.skill.noSkill) u.skill.spCostMul = 0.1;
    };
    battle.on('battleStart', () => { for (const u of battle.allies()) cheap(u); }, { priority: 10 });
    battle.on('deploy', (ctx) => cheap(ctx && ctx.unit));
  }

  // 惊变羁绊（战斗侧）：每个玩家各自一份（自己的卡 → 自己的单位），不再并成全队一份
  try {
    for (const [pid, ids] of picks) installJibianBonds(battle, new Set(ids.keys()), pid);
  } catch { /* 不能因为羁绊把对局搞崩 */ }

  // 仇名录（稀有，owner 2026-10-25）：攻击力 +2%，每击倒一名敌人永久额外 +0.2%
  if (has('jibian_chouminglu')) {
    const KEY = 'jibian:chouminglu';
    const kills = new Map();
    const nOf = (pid) => count(pid, 'jibian_chouminglu');
    const apply = (u) => {
      if (!u || u.side !== 'ally' || u.kind !== 'op' || u.ownerId == null) return;
      const n = nOf(u.ownerId);
      if (!(n > 0)) return;
      const atkPct = 0.02 * n + 0.002 * (kills.get(u.ownerId) || 0) * n;
      try { battle.addBuff(u, { key: KEY, mods: { atkPct }, refresh: 'replace', persist: true, allowDead: true }); } catch { /* 不影响对局 */ }
    };
    battle.on('battleStart', () => { for (const u of battle.allies()) apply(u); }, { priority: 10 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
    battle.on('kill', (ctx) => {
      const k = ctx && ctx.killer;
      if (!k || k.side !== 'ally' || k.ownerId == null || !(nOf(k.ownerId) > 0)) return;
      kills.set(k.ownerId, (kills.get(k.ownerId) || 0) + 1);
      for (const u of battle.allies()) if (u && u.ownerId === k.ownerId) apply(u);
    });
  }

  // 霸王血铠（稀有，owner 2026-10-26）：获得相当于自身生命值 20% 的额外攻击力
  if (has('jibian_bawangxuekai')) {
    const KEY = 'jibian:bawangxuekai';
    const apply = (u) => {
      if (!u || u.side !== 'ally' || u.kind !== 'op' || u.ownerId == null) return;
      if (!(count(u.ownerId, 'jibian_bawangxuekai') > 0)) return;
      const hp = Number(u.s && u.s.maxHp) || 0;
      const atk = Math.max(0, Math.floor(hp * 0.2));
      if (!(atk > 0)) return;
      try { battle.addBuff(u, { key: KEY, mods: { atkFlat: atk }, refresh: 'replace', persist: true, allowDead: true }); } catch { /* 不影响对局 */ }
    };
    battle.on('battleStart', () => { for (const u of battle.allies()) apply(u); }, { priority: 11 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
    battle.on('layerGain', () => { for (const u of battle.allies()) apply(u); });
  }

  // 心之钢（传说，owner 2026-10-26）：攻击额外造成 700(+3% 最大生命) 物理伤害并永久 +10% 该伤害的最大生命
  //   （每个目标 30s 冷却）；每 10000 最大生命 +3% 体型（纯视觉）。
  if (has('jibian_xinzhigang')) {
    const KEY = 'jibian:xinzhigang';
    const CD = 30, BASE = 700, HP_RATIO = 0.03, GAIN_RATIO = 0.1;
    const last = new Map();   // 目标 uid → 上次触发时间
    const grow = new Map();   // 单位 uid → 累计永久最大生命
    const refreshScale = (u) => {
      if (!u) return;
      setVisScalePart(u, 'heartsteel', heartsteelScale(Number(u.s && u.s.maxHp) || 0));
    };
    const applyHp = (u) => {
      const n = grow.get(u.uid ?? u.id) || 0;
      if (!(n > 0)) return;
      try { battle.addBuff(u, { key: KEY, mods: { hpFlat: n }, refresh: 'replace', persist: true, allowDead: true }); } catch { /* 不影响对局 */ }
    };
    battle.on('battleStart', () => { for (const u of battle.allies()) { applyHp(u); refreshScale(u); } }, { priority: 12 });
    battle.on('deploy', (ctx) => { const u = ctx && ctx.unit; if (u) { applyHp(u); refreshScale(u); } });
    battle.on('hit', (ctx) => {
      const dmg = ctx && ctx.dmg;
      const src = (ctx && (ctx.credit ?? ctx.source)) || null;
      const t = ctx && ctx.target;
      if (!dmg || !src || !t || src.side !== 'ally' || src.kind !== 'op' || t.side !== 'enemy' || !src.alive) return;   // 仅干员
      if (!(count(src.ownerId, 'jibian_xinzhigang') > 0)) return;
      // 附加伤害自己触发的 hit 不再连锁（伤害 tag 是主保险；battle.mem 不是 0.3.3 的字段，故只作兼容读）
      if (Array.isArray(dmg.tags) && dmg.tags.includes('jibian:xinzhigang')) return;
      const tid = t.uid ?? t.id;
      const now = Number(battle.time) || 0;
      const prev = last.get(tid);
      if (prev != null && now - prev < CD) return;
      last.set(tid, now);
      const hp = Number(src.s && src.s.maxHp) || 0;
      const amount = BASE + hp * HP_RATIO;
      try { battle.dealDamage(src, t, { amount, type: 'phys', canDodge: false, tags: ['jibian:xinzhigang'] }); }
      catch { /* 目标已离场等 */ }
      try { battle.fx('heartsteel', { x: src.x, y: src.y, id: src.id, src: src.id }); } catch { /* 音效事件失败不影响伤害 */ }
      const gain = amount * GAIN_RATIO;
      const k = src.uid ?? src.id;
      grow.set(k, (grow.get(k) || 0) + gain);
      applyHp(src);
      try { battle.heal(src, src, gain, { self: true }); } catch { /* ignore */ }
      for (const u of battle.allies()) if (u.ownerId === src.ownerId) refreshScale(u);
    });
  }

  // 火力不足恐惧症：我方干员开技能 → 子弹数翻倍
  if (has('jibian_huolibuzu')) {
    battle.on('skillStart', ({ unit, skill }) => { doubleAmmoForJibian(battle, unit, skill); }, { priority: -20 });
    battle.on('skillEnd', ({ skill }) => { if (skill) skill.jibianHuoliDone = false; });
  }

  // 数万真言（史诗）：技力需求 +100%（spCostMul 2），技能持续期间攻击力 +300%（skillStart/skillEnd 挂 buff）
  if (has('jibian_shuwanzhenyan')) {
    const ATK_KEY = P + 'shuwanzhenyan:atk';
    const bump = (u) => {
      if (!u || u.side !== 'ally') return;
      if (u.skill && !u.skill.noSkill) u.skill.spCostMul = 2;
    };
    battle.on('battleStart', () => { for (const u of battle.allies()) bump(u); }, { priority: 10 });
    battle.on('deploy', (ctx) => bump(ctx && ctx.unit));
    battle.on('skillStart', (ctx) => {
      const u = ctx && ctx.unit;
      if (!u || u.side !== 'ally' || !u.alive) return;
      battle.addBuff(u, { key: ATK_KEY, mods: { atkPct: 3 } });
    });
    battle.on('skillEnd', (ctx) => {
      const u = ctx && ctx.unit;
      if (u) battle.removeBuff(u, ATK_KEY);
    });
  }

  // 无下限术式（传说）：「你的所有干员获得99.9%的闪避」（dodgePhys / dodgeArts 按 1 − Π(1−p) 合成）
  if (has('jibian_wuxiaxian')) {
    const DODGE_KEY = P + 'wuxiaxian';
    const apply = (u) => {
      if (!u || u.side !== 'ally') return;
      passiveBuff(battle, u, `${DODGE_KEY}:${u.uid ?? ''}`, { dodgePhys: 0.999, dodgeArts: 0.999 });
    };
    battle.on('battleStart', () => { for (const u of battle.allies()) apply(u); }, { priority: 10 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
  }

  // ---- 0. per-piece refs (超大杯): only the operator the card named, wherever it stands.
  if (scoped.length) {
    const apply = (u) => {
      if (!u || u.side !== 'ally' || u.uid == null) return;
      for (const s of scoped) {
        if (String(s.params.uid) !== String(u.uid)) continue;
        if (s.id === 'chaodabei') {
          passiveBuff(battle, u, `${P}chaodabei:${u.uid}`, { ...directMods({ atk: Number(s.params.atkPct) || 2 }), spRecoveryFlat: Number(s.params.spRecoveryFlat) || 2 });
        }
      }
    };
    battle.on('battleStart', () => { for (const u of battle.allies()) apply(u); }, { priority: 10 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
  }

  // ---- 0b. 金酒之杯: one buff per operator per pick, from the numbers the prep side wrote into `params`.
  if (cup.size) {
    const apply = (u) => {
      if (!u) return;
      const list = cup.get(u.ownerId);
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        const p = list[i] || {};
        const aspd = Number.isFinite(p.aspd) ? p.aspd : 0;
        const atk = Number.isFinite(p.atkPct) ? p.atkPct : 0;
        const hp = Number.isFinite(p.hpPct) ? p.hpPct : 0;
        if (!aspd && !atk && !hp) continue;
        passiveBuff(battle, u, `${P}jinjiuzhibei:${i}`, { ...directMods({ atk, hp }), ...(aspd ? { aspd } : {}) });
      }
    };
    battle.on('battleStart', () => {
      for (const pid of cup.keys()) for (const u of ownUnits(battle, pid)) apply(u);
    }, { priority: 10 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
  }

  // ---- 1. passives on every own operator, from battle start on.
  // priority 10: 晚安教官 / 星界躯体 pick 场上生命最高的干员 by the operator's OWN max HP, so this runs before the
  // battleStart handlers that add HP.
  battle.on('battleStart', () => {
    for (const [pid, ids] of picks) {
      const ops = playerOps(battle, pid);
      for (const u of ops) {
        for (const [id, modsOf] of OP_PASSIVES) {
          const n = ids.get(id) ?? 0;
          if (n > 0) passiveBuff(battle, u, P + id, modsOf(n));
        }
        // 嗜血: "你的干员不再成为友方单位的治疗目标" — 引擎的 noHeal 旗标（自身吸血是 self heal，仍然生效）
        if (ids.has('jibian_shixue')) {
          battle.addBuff(u, { key: P + 'jibian_shixue', flags: { noHeal: true }, persist: true, allowDead: true, refresh: 'replace' });
        }
      }
      // 晚安教官 / 星界躯体: ONE operator (highest max HP on the field at battle start)
      const field = playerOps(battle, pid, { fieldOnly: true });
      if (field.length) {
        let top = field[0];
        for (const u of field) if (u.s.maxHp > top.s.maxHp) top = u;
        const nW = ids.get('jibian_wananjiaoguan') ?? 0;
        const nX = ids.get('jibian_xingjieshenti') ?? 0;
        if (nW > 0) passiveBuff(battle, top, P + 'jibian_wananjiaoguan', { hpPct: 1 * nW, defFlat: 400 * nW, blockCnt: 2 * nW });
        // ★ 2026-10-26（owner）：星界躯体改成「我方每个干员生命值 +150%」
        if (nX > 0) for (const u of field) passiveBuff(battle, u, P + 'jibian_xingjieshenti', { hpPct: 1.5 * nX });
      }
    }
  }, { priority: 10 });

  installEnemyAuras(battle, picks, count, has);

  // ---- 1d. 大乱斗（owner 2026-10-16）: 战斗开始时你的所有干员部署位置随机改变（只在自己的合法可部署格里洗牌，
  //   近战/远程分开；用 battle.rng ⇒ 同种子可复现）。出老千时不改位置、攻击力加成保留。
  if (has('jibian_daluandou')) {
    const isRangedUnit = (u) => u?.def?.position === 'RANGED' || u?.profile?.attack === 'RANGED';
    const shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) { const j = battle.rng.int(i + 1); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
      return arr;
    };
    battle.on('battleStart', () => {
      for (const [pid, ids] of picks) {
        if (!(ids.get('jibian_daluandou') ?? 0)) continue;
        const noShuffle = cheatPicks(battle);
        if (noShuffle) { for (const u of playerOps(battle, pid)) { if (u && u.alive) passiveBuff(battle, u, P + 'daluandou:atk', { atkMul: 2 }); } continue; }
        const ps = (battle.players || []).find((p) => p && p.playerId === pid);
        if (!ps) continue;
        const melee = [], ranged = [];
        for (let r = 0; r < GEO.ROWS; r++) {
          for (let c = 0; c < GEO.COLS; c++) {
            if (!battle.grid.inRect(r, c) || !battle.onOwnBoard(ps, r, c)) continue;
            if (battle.grid.canStand(r, c, { ranged: false })) melee.push([r, c]);
            else if (battle.grid.canStand(r, c, { ranged: true })) ranged.push([r, c]);
          }
        }
        const ops = playerOps(battle, pid).filter((u) => u && u.alive && !u.removed && u.kind === 'op');
        const mUnits = shuffle(ops.filter((u) => !isRangedUnit(u)));
        const rUnits = shuffle(ops.filter(isRangedUnit));
        const freeM = shuffle(melee.filter(([r, c]) => !battle.isReservedTile(r, c)));
        const freeR = shuffle(ranged.filter(([r, c]) => !battle.isReservedTile(r, c)));
        for (const u of mUnits) { const t = freeM.pop(); if (t) battle.relocate(u, t[0], t[1]); }
        for (const u of rUnits) { const t = freeR.pop(); if (t) battle.relocate(u, t[0], t[1]); }
        // ★ 2026-10-17（用户）：位置被打乱，但攻击力翻倍
        for (const u of ops) passiveBuff(battle, u, P + 'daluandou:atk', { atkMul: 2 });
      }
    }, { priority: 5 });
  }

  // ---- 1e. 薛定谔的猫（owner 2026-10-16）: 战斗开始时每个干员随机「无法被击倒」或「立刻被击倒且无法再部署」。
  //   不死的走 `fatal` 钩子把伤害按回去；处决的走正常 dealDamage，所以「自爆卡车」这类死亡钩子照常触发。
  //   0.3.3：`u.redeployLocked` 已不存在，改写成 `u.respawnAt = Infinity`（_checkRedeploys 便永远不会把它放回来）。
  if (has('jibian_xuedingedemao')) {
    battle.on('battleStart', () => {
      for (const [pid, ids] of picks) {
        if (!(ids.get('jibian_xuedingedemao') ?? 0)) continue;
        for (const u of playerOps(battle, pid)) {
          if (!u || !u.alive) continue;
          const lucky = cheatPicks(battle) ? true : battle.rng() < 0.5;
          u.mem.catLucky = lucky;
          if (!lucky) {
            try {
              battle.dealDamage(null, u, { amount: 1e9, type: 'true', canDodge: false, sourceless: true, tags: ['cat'] });
            } catch { /* 已倒地/不可选中：跳过 */ }
            if (!u.alive) u.respawnAt = Infinity;
          }
        }
      }
    }, { priority: 5 });
    battle.on('fatal', (ctx) => {
      const u = ctx && ctx.unit;
      if (!u || u.side !== 'ally' || !u.mem || !u.mem.catLucky) return;
      ctx.prevented = true;
      if (u.hp < 1) u.hp = 1;
    }, { priority: -999 });
  }

  // ---- 黑闪（jibian_heishan，传说，现代最强）：暴击率 +50 个百分点；每次暴击回 3 技力。
  //   暴击本身由 `server/sim/content/forge.js`（锻造器战斗侧）实现：它在 `hit` 里读 `s.critRate` 掷骰、命中时把
  //   `dmg.mul *= 2` 并置 `dmg.crit`。所以这张卡只做两件事：① 挂 `critRate: 0.5` 的常驻 buff（与锻造器 5% 基础加算）；
  //   ② 注册 priority -10 的 hit 钩子（排在 forge 之后），看到 `dmg.crit` 就给出手者 +3 技力，每次暴击都回、无上限。
  //   生效前提：`battle.flags.forge`（engine-core T11）或炸惊视图 `battle.zj` 非空 —— 否则 forge 不装、`s.critRate`
  //   不会被任何钩子读，这张卡就是惰性的（官方四档 / 湮灭房本来也抽不到它）。
  for (const [pid, ids] of picks) {
    if (!(ids.get('jibian_heishan') ?? 0)) continue;
    const HEISHAN_CRIT = P + 'heishan:crit';
    const applyOne = (u) => {
      if (!u || u.side !== 'ally' || u.removed || u.ownerId !== pid) return;
      const canCrit = u.kind === 'op' || Number(u.s && u.s.critRate) > 0;
      if (!canCrit) return;
      if (typeof u.findBuff === 'function' && u.findBuff(HEISHAN_CRIT)) return;
      battle.addBuff(u, { key: HEISHAN_CRIT, mods: { critRate: 0.5 }, persist: true });
    };
    for (const u of battle.allyUnits) applyOne(u);
    battle.on('deploy', (ctx) => applyOne(ctx && ctx.unit));
    battle.on('hit', (ctx) => {
      const dmg = ctx && ctx.dmg;
      const s = ctx && (ctx.credit ?? ctx.source);
      if (!dmg || !dmg.crit || !s || s.side !== 'ally' || s.ownerId !== pid) return;
      if (s.skill && typeof s.skill.gainSp === 'function') s.skill.gainSp(3, 'jibian');
    }, { priority: -10 });
  }

  // ---- 1e-2. 加入大群 / 叠层手：特质加层发生在 sim 里（gainLayers → battle.addLayers, reason='garrison'），
  //   所以在加层的那一刻处理 —— battle 的 layerGain 钩子。需要的两个 prep 侧事实由 match 写进 jibianFlags。
  {
    const jiaru = has('jibian_jiarudaqun');
    const diec = has('jibian_diecengshou');
    if (jiaru || diec) {
      battle.on('layerGain', (ctx) => {
        const pid = ctx && ctx.playerId;
        if (!pid || !(ctx.n > 0)) return;
        if (!/^garrison(:|$)/.test(String(ctx.reason || ''))) return;
        const ps = (battle.players || []).find((p) => p && p.playerId === pid);
        const flags = (ps && (ps.jibianFlags || (ps.input && ps.input.jibianFlags))) || {};
        const extra = jibianGarrisonExtra(ctx.n, {
          bondId: ctx.bondId,
          jiaru: jiaru && count(pid, 'jibian_jiarudaqun') > 0,
          skadi: !!flags.skadi,
          diecengshou: diec && count(pid, 'jibian_diecengshou') > 0,
          doubler: !!flags.doubler,
        });
        if (extra > 0) ctx.n += extra;
      });
    }
  }

  // ---- 1e-3. 二极管（史诗）：「你的干员触发卫戍特质时，会获得以下随机一种效果：此次特质效果翻倍 / 此次特质效果不生效」。
  //   挂点 = `battle.addLayers` 的 `layerGain` 钩子（reason `'garrison'`），和上一段「加入大群 / 叠层手」同一个位置：
  //   本卡**排在它之后**注册，所以掷的是「已经把那份额外层数加进去之后」的总量 —— 卡面说的「此次特质效果」是整次触发
  //   的效果，不只是特质自己那一笔。[ASSUMED] 「特质效果」在 0.3.3 里只有叠层看得见（技力/伤害那部分没有可拦截的点），
  //   与已实现的「加入大群 / 叠层手」同一口径。
  //   一次**触发**只掷一次：同一时刻、同一来源的几笔加层共用一个结果（参考包 garrisons/battle.js 的 diode 也是按触发
  //   掷一次，2026-10-18 业主「一次触发要产出多笔加层时…否则两笔会各掷一次」）。抽样走 `battle.rng`（禁 Math.random）。
  //   出老千（cheat 羁绊，成员含本卡）：只会翻倍、不再「不生效」—— 与 jibianBonds 的 cheat 定义、参考包一致。
  if (has('jibian_erjiguan')) {
    const DIODE_DOUBLE = 0.5;
    let lastKey = null;
    let mult = 1;
    battle.on('layerGain', (ctx) => {
      const pid = ctx && ctx.playerId;
      if (!pid || !(ctx.n > 0)) return;
      if (!/^garrison(:|$)/.test(String(ctx.reason || ''))) return;
      if (!(count(pid, 'jibian_erjiguan') > 0)) return;
      const src = ctx.source;
      // 一次触发的几笔加层：同一玩家 + 同一来源 + 同一时刻 ⇒ 同一次掷骰（时间取到毫秒，浮点误差内也稳定）
      const key = `${pid}|${src ? (src.uid ?? src.id ?? '?') : '-'}|${Math.round((Number(battle.time) || 0) * 1000)}`;
      if (key !== lastKey) {
        lastKey = key;
        mult = cheatPicks(battle) || battle.rng() < DIODE_DOUBLE ? 2 : 0;
      }
      ctx.n = mult > 0 ? ctx.n * mult : 0;
    });
  }

  // ---- 1f. 赤霄剑法（owner 2026-10-16）: 所有干员造成的伤害改为弱点伤害（物理/法术里取目标抗性更低的那种）。
  if (has('jibian_chixiaojianfa')) {
    // 打开赤刃明霄陈三技能剑气波的每击上限（[ASSUMED] kits/ops/op-chen3.js 需读这个 battle 字段）
    battle.jibianChen3WaveCap = 200000000;
    battle.on('hit', (ctx) => {
      const dmg = ctx && ctx.dmg;
      const src = (ctx && (ctx.credit ?? ctx.source)) || null;
      const t = ctx && ctx.target;
      if (!dmg || !src || !t || src.side !== 'ally' || t.side !== 'enemy') return;
      try { weaknessRetype(dmg, src, t); } catch { /* 目标已离场：跳过 */ }
    });
  }

  // ---- 2. 击杀: 罪恶快感（20 技力）
  if (has('jibian_zuiegankuai')) {
    battle.on('kill', (ctx) => {
      const killer = ctx && ctx.killer;
      const victim = ctx && ctx.victim;
      if (!killer || !victim || victim.side !== 'enemy' || killer.side !== 'ally') return;
      const nZ = count(killer.ownerId, 'jibian_zuiegankuai');
      if (nZ > 0 && killer.skill) for (let i = 0; i < nZ; i++) killer.skill.gainSp(20, 'jibian');
    });
  }

  // 坦克引擎（owner 2026-10-26）：击杀 +1 层：体型 +5%、最大生命 +5%，可无限叠加；阵亡损失 65% 层数。
  if (has('jibian_tankeyinqing')) {
    const KEY = P + 'jibian_tankeyinqing:layers';
    const layers = new Map();
    const keyOf = (u) => u.uid ?? u.id;
    const owned = (u) => !!u && u.side === 'ally' && u.kind === 'op' && count(u.ownerId, 'jibian_tankeyinqing') > 0;
    const apply = (u) => {
      if (!owned(u)) return;
      const n = layers.get(keyOf(u)) || 0;
      try { battle.addBuff(u, { key: KEY, mods: { hpPct: 0.05 * n }, refresh: 'replace', persist: true, allowDead: true }); } catch { /* 不影响对局 */ }
      setVisScalePart(u, 'tank', 1 + 0.05 * n);
    };
    battle.on('battleStart', () => { for (const u of battle.allies()) apply(u); }, { priority: 12 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
    battle.on('kill', (ctx) => {
      const k = ctx && ctx.killer;
      if (!k || !owned(k)) return;
      const id = keyOf(k);
      layers.set(id, (layers.get(id) || 0) + 1);
      apply(k);
    });
    battle.on('death', (ctx) => {
      const u = ctx && ctx.unit;
      if (!u || !owned(u)) return;
      const id = keyOf(u);
      const n = layers.get(id) || 0;
      if (!(n > 0)) return;
      layers.set(id, Math.floor(n * 0.35));
      apply(u);
    });
  }

  // 缩小引擎（owner 2026-10-26）：击杀 +1 层：体型 -4%、技力恢复 +0.05/s，无限叠加；阵亡损失 65% 层数。
  if (has('jibian_suoxiaoyinqing')) {
    const KEY = P + 'jibian_suoxiaoyinqing:layers';
    const layers = new Map();
    const keyOf = (u) => u.uid ?? u.id;
    const owned = (u) => !!u && u.side === 'ally' && u.kind === 'op' && count(u.ownerId, 'jibian_suoxiaoyinqing') > 0;
    const apply = (u) => {
      if (!owned(u)) return;
      const n = layers.get(keyOf(u)) || 0;
      try { battle.addBuff(u, { key: KEY, mods: { spRecoveryFlat: 0.05 * n }, refresh: 'replace', persist: true, allowDead: true }); } catch { /* 不影响对局 */ }
      setVisScalePart(u, 'shrink', 1 - 0.04 * n);
    };
    battle.on('battleStart', () => { for (const u of battle.allies()) apply(u); }, { priority: 12 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
    battle.on('kill', (ctx) => {
      const k = ctx && ctx.killer;
      if (!k || !owned(k)) return;
      const id = keyOf(k);
      layers.set(id, (layers.get(id) || 0) + 1);
      apply(k);
    });
    battle.on('death', (ctx) => {
      const u = ctx && ctx.unit;
      if (!u || !owned(u)) return;
      const id = keyOf(u);
      const n = layers.get(id) || 0;
      if (!(n > 0)) return;
      layers.set(id, Math.floor(n * 0.35));
      apply(u);
    });
  }

  // ---- 3. 攻击后: 踢踏舞（攻速叠层）/ 美国子弹（范围内随机敌人吃 40% 攻击力物理伤害）
  if (has('jibian_titawu') || has('jibian_meiguozidan')) {
    battle.on('attack', (ctx) => {
      const a = ctx && ctx.attacker;
      if (!a || a.side !== 'ally') return;
      const pid = a.ownerId;
      // 踢踏舞: 普通攻击后才叠（技能自身的命中不算普通攻击），每次 +2 攻速 2s，'stack' 刷新计时
      const nT = count(pid, 'jibian_titawu');
      if (nT > 0 && !ctx.isSkill) {
        for (let i = 0; i < nT; i++) battle.addBuff(a, { key: P + 'jibian_titawu', mods: { aspd: 2 }, duration: 2, refresh: 'stack', maxStacks: 1e6 });
      }
      // 美国子弹: 每次攻击（含技能攻击）各发一颗，目标为攻击范围内随机一名敌人
      const nB = count(pid, 'jibian_meiguozidan');
      if (nB > 0) {
        const foes = battle.enemiesInKeys(a.rangeKeys, a, a.profile);
        if (foes.length) {
          for (let i = 0; i < nB; i++) {
            const t = foes[Math.floor(battle.rng() * foes.length) % foes.length];
            if (!t || !t.alive) continue;
            battle.dealDamage(a, t, battle.makeDamage({ amount: a.s.atk * 0.4, type: 'phys', isAttack: true, isProjectile: true, tags: ['jibian'] }));
          }
        }
      }
    });
  }

  // ---- 4. 普通攻击吸血: 吸血习性 (15%) / 嗜血 (25%)。`beforeAttack` 记下这一击是不是技能（伤害管线同步）。
  if (has('jibian_xixuexixing') || has('jibian_shixue')) {
    const inFlight = new Map();
    battle.on('beforeAttack', (ctx) => {
      const a = ctx && ctx.attacker;
      if (a && a.side === 'ally') inFlight.set(a.id, !!ctx.isSkill);
    });
    battle.on('damaged', (ctx) => {
      const s = ctx && ctx.source;
      const t = ctx && ctx.target;
      if (!s || !t || s.side !== 'ally' || t.side !== 'enemy') return;
      if (inFlight.get(s.id)) return;                 // 技能伤害不算普通攻击
      if (!(ctx.amount > 0) || !s.alive) return;
      const nS = count(s.ownerId, 'jibian_shixue');
      const nX = count(s.ownerId, 'jibian_xixuexixing');
      const pct = 0.25 * nS + 0.15 * nX;
      if (pct > 0) battle.heal(s, s, ctx.amount * pct, { self: true });
    });
  }

  // ---- 5. 你摸不到: 开启技能后无敌 1s
  if (has('jibian_nimobudao')) {
    battle.on('skillStart', (ctx) => {
      const u = ctx && ctx.unit;
      if (!u || u.side !== 'ally') return;
      const n = count(u.ownerId, 'jibian_nimobudao');
      if (n > 0) battle.addBuff(u, { key: P + 'jibian_nimobudao', flags: { invulnerable: true }, duration: 1 * n, refresh: 'replace', visible: true });
    });
  }

  // ---- 6. ？！冰？！: 寒冷/冻结持续时间翻倍（+ 卡主专属音效 cue）
  if (has('jibian_bing')) {
    battle.on('beforeStatus', (ctx) => {
      if (!ctx || (ctx.status !== 'cold' && ctx.status !== 'freeze')) return;
      const src = ctx.source;
      if (!src || src.side !== 'ally') return;
      const n = count(src.ownerId, 'jibian_bing');
      if (n <= 0) return;
      if (Number.isFinite(ctx.duration)) ctx.duration *= 1 + n;
      battle.fx('jibianBing', { x: src.x ?? 0, y: src.y ?? 0, id: src.id, owner: src.ownerId, status: ctx.status });
    });
  }

  // ---- 7. per-instance damage multipliers — ？！冰？！ (+50% vs a chilled/frozen target) / 元素大师 (burst ×2)
  if (has('jibian_bing') || has('jibian_yuansudashi')) {
    battle.on('hit', (ctx) => {
      const dmg = ctx && ctx.dmg;
      const s = (ctx && (ctx.credit ?? ctx.source)) || null;
      const t = ctx && ctx.target;
      if (!dmg || !s || !t || s.side !== 'ally' || t.side !== 'enemy') return;
      const nB = count(s.ownerId, 'jibian_bing');
      if (nB > 0 && chilled(t)) dmg.mul *= 1 + 0.5 * nB;
      // 元素大师: 爆发的每一跳都带 'burst' tag（即时命中 / 凋亡每秒 / 侵蚀真伤），所以爆发的伤害全部翻倍
      const nE = count(s.ownerId, 'jibian_yuansudashi');
      if (nE > 0 && Array.isArray(dmg.tags) && dmg.tags.includes('burst')) dmg.mul *= 1 + nE;
    });
  }

  // ---- 8. 文明的存续: 对敌方造成的真实伤害 +200%
  if (has('jibian_wenmingdecunxu')) {
    battle.on('enemySpawn', (ctx) => {
      const e = ctx && ctx.enemy;
      if (!e || !e.alive) return;
      const pid = enemyOwner(battle, e);
      const n = count(pid, 'jibian_wenmingdecunxu');
      if (n > 0) battle.addBuff(e, { key: P + 'jibian_wenmingdecunxu', mods: { trueTakenMul: 1 + 2 * n }, persist: true });
    });
  }

  // ===================================================================================================================
  // 第二批（12 张盟约惊变 + 8 张通用惊变）—— 战斗侧
  // ② 等待雪 / ③ 银质子弹 / ④ 骑士竞技 / ⑤ 老霸道了 / ⑬ 假想敌 / ⑰⑱ 类型转换 都挂在 `hit`（dmg 可变）；
  // ⑨ ？！拉拉？！挂 `kill` + gainLayers；⑯ 自爆卡车挂 `death`；⑬ 假想敌另在 battleStart/deploy 铺额外目标格。
  const NEW_HIT = ['jibian_dengdaixue', 'jibian_chunyinzidan', 'jibian_qishijingji', 'jibian_laobadao',
    'jibian_mofazhuanwuli', 'jibian_wulizhuanmofa', 'jibian_jiaxiangdi'];
  if (NEW_HIT.some((id) => has(id))) {
    // ④ 骑士竞技 需要"这一击锁定了几个目标"：hit/damaged 的 ctx 都没有目标数，只有 ai.js 的 `attack` 钩子有 `targets`。
    const attackTargets = new Map();
    battle.on('attack', (ctx) => {
      const a = ctx && ctx.attacker;
      if (!a || a.side !== 'ally') return;
      attackTargets.set(a.id, Array.isArray(ctx.targets) ? ctx.targets.length : 0);
    });
    battle.on('hit', (ctx) => {
      const dmg = ctx && ctx.dmg;
      const s = (ctx && (ctx.credit ?? ctx.source)) || null;
      const t = ctx && ctx.target;
      if (!dmg || !s || !t || s.side !== 'ally' || t.side !== 'enemy') return;
      const pid = s.ownerId;
      const n = (id) => count(pid, id);
      const isDot = Array.isArray(dmg.tags) && (dmg.tags.includes('dot') || dmg.tags.includes('periodic'));

      // ② 等待雪，埋葬这一切 —— 谢拉格干员造成伤害时 30% 概率 3s 寒冷 + 20% 脆弱
      const nSnow = n('jibian_dengdaixue');
      if (nSnow > 0 && isMember(battle, s, 'kjeragShip') && battle.rng() < 0.3) {
        battle.applyStatus(t, 'cold', { duration: 3, source: s });
        battle.applyStatus(t, 'fragile', { duration: 3, value: 0.2, source: s });
      }
      // ③ 银质子弹 —— 拉特兰干员造成伤害时挂可叠加流血（1% 最大生命/s，单跳 ≤ 20 万，3s）。流血自己的 tick 跳过。
      const nSilver = n('jibian_chunyinzidan');
      if (nSilver > 0 && !isDot && isMember(battle, s, 'lateranoShip')) {
        for (let i = 0; i < nSilver; i++) {
          battle.addBuff(t, {
            key: P + 'chunyinzidan', duration: 3, interval: 1, refresh: 'stack', maxStacks: 1e6, visible: false,
            onTick: ({ battle: b, unit }) => {
              const per = Math.min(200000, (unit.s.maxHp || 0) * 0.01);
              b.dealDamage(s.alive ? s : null, unit, periodicDamage(per));
            },
          });
        }
      }
      // ④ 骑士竞技 —— 仅对一名敌方单位造成伤害时 +400%（×5/张）
      const nJoust = n('jibian_qishijingji');
      if (nJoust > 0 && !isDot && attackTargets.get(s.id) === 1 && isMember(battle, s, 'kazimierzShip')) {
        dmg.mul *= 1 + 4 * nJoust;
      }
      // ⑤ “老霸道了” —— 攻击范围总格数 > 7 时，同时对多名敌人造成伤害的伤害 +325%
      //   （溅射受害者不在 attack 钩子的 targets 里，所以 dmg.isSplash 与 targets > 1 两条都算）
      const nBoss = n('jibian_laobadao');
      if (nBoss > 0 && (dmg.isSplash || (attackTargets.get(s.id) || 0) > 1) && isMember(battle, s, 'kazimierzShip')) {
        const cells = Array.isArray(s.baseRangeKeys) ? s.baseRangeKeys.length : (Array.isArray(s.rangeKeys) ? s.rangeKeys.length : 0);
        if (cells > 7) dmg.mul *= 1 + 3.25 * nBoss;
      }
      // ⑰⑱ 魔法转物理（+30%）/ 物理转魔法 —— 按原始类型判，两张同时在手时不互抵（魔法转物理优先）。
      //   ★ 羁绊「伤害转伤害」已把这次伤害改成真伤时，这两张卡不要再把它转回物理/法术。
      if (dmg.type === 'true') return;
      const origType = dmg.type;
      const nA2P = n('jibian_mofazhuanwuli');
      const nP2A = n('jibian_wulizhuanmofa');
      if (nA2P > 0 && (origType === 'arts' || nP2A > 0)) { dmg.type = 'phys'; dmg.mul *= 1 + 0.3 * nA2P; }
      else if (origType === 'phys' && nP2A > 0) { dmg.type = 'arts'; }
      // ⑬ 假想敌 —— 打的是"攻击范围之外"的敌人，伤害 ×0.3
      const nAir = n('jibian_jiaxiangdi');
      if (nAir > 0 && !isDot && !inBaseRange(s, t)) dmg.mul *= 0.3;
    });
  }

  // ⑬ 假想敌 —— 把每个己方干员的额外目标格铺满全场（索敌仍按引擎优先级）
  if (has('jibian_jiaxiangdi')) {
    const allKeys = [];
    for (let k = 0; k < GEO.ROWS * GEO.COLS; k++) allKeys.push(k);
    const spread = (u) => { if (u && u.side === 'ally' && u.kind === 'op') battle.setExtraRange(u, allKeys); };
    battle.on('battleStart', () => { for (const u of battle.allies()) spread(u); }, { priority: 10 });
    battle.on('deploy', (ctx) => spread(ctx && ctx.unit));
  }

  // ⑨ ？！拉拉？！ —— 【叙拉古】干员击倒敌人时，已激活的【叙拉古】层数 +10
  if (has('jibian_lala')) {
    battle.on('kill', (ctx) => {
      const killer = ctx && ctx.killer;
      const victim = ctx && ctx.victim;
      if (!killer || !victim || victim.side !== 'enemy' || killer.side !== 'ally') return;
      const n = count(killer.ownerId, 'jibian_lala');
      if (n <= 0 || !isMember(battle, killer, 'siracusaShip')) return;
      for (let i = 0; i < n; i++) {
        gainLayers(battle, { playerId: killer.ownerId, bonds: 'siracusaShip', n: 10, requireActive: true, source: killer, reason: P + 'lala' });
      }
    });
  }

  // ⑱ 轻拍背部（稀有，现代最强羁绊）：因阻挡数不足而穿过干员的敌人，每只给该干员 +1 层次数盾
  //   [ASSUMED] 参考包用 `blockFull` 钩子；0.3.3 的 sim 没有这个事件（blocking.js 只发 `blocked`），需要 engine-core 补。
  if (has('jibian_qingpaibeibu')) {
    battle.on('blockFull', (c) => {
      const u = c && c.blocker;
      if (!u || u.kind !== 'op' || !u.s) return;
      if (count(u.ownerId, 'jibian_qingpaibeibu') <= 0) return;
      try { addShieldLayer(battle, u, 'jibian:qingpaibeibu', 999); } catch { /* 盾层出错不影响战斗 */ }
    }, { priority: -10 });
  }

  // ⑲ 折射（史诗，owner 2026-10-19）：所有干员法术抗性 +70
  if (has('jibian_zheshe')) {
    const apply = (u) => {
      if (!u || u.side !== 'ally') return;
      BOND_ATTR(battle, u, 'zheshe', { resFlat: 70 });
    };
    battle.on('battleStart', () => { for (const u of battle.allies()) apply(u); }, { priority: 20 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
  }

  // 鲁莽（普通）：全队攻击力 +200%、攻速 +60；每次攻击 30% 概率打空（本次伤害归零）
  if (has('jibian_lumang')) {
    const LUMANG_KEY = P + 'lumang';
    const applyLumang = (u) => {
      if (!u || u.side !== 'ally') return;
      passiveBuff(battle, u, `${LUMANG_KEY}:${u.uid ?? ''}`, directMods({ atk: 2 }, { aspd: 60 }));
    };
    battle.on('battleStart', () => { for (const u of battle.allies()) applyLumang(u); }, { priority: 10 });
    battle.on('deploy', (ctx) => applyLumang(ctx && ctx.unit));
    battle.on('hit', (ctx) => {
      const dmg = ctx && ctx.dmg;
      const src = ctx && (ctx.credit ?? ctx.source);
      if (!dmg || !src || src.side !== 'ally' || !dmg.isAttack) return;
      if (battle.rng() < 0.3) dmg.mul = 0;
    }, { priority: -50 });
  }

  // ⑰ 伟大封印（传说羁绊：三月五日 + 总攻击）—— 结城理死亡时处决血量最高的敌人，整局一次
  if (has('jibian_sanyuewuri') && has('jibian_zonggongji')) {
    battle.on('death', (ctx) => {
      const u = ctx && ctx.unit;
      if (!u || u.side !== 'ally' || u.kind !== 'op' || !u.s) return;
      const cid = String(u.chessId || u.baseId || u.defId || '');
      if (!cid.startsWith('chess_zj_60_5')) return;      // 只认结城理
      // ★ 按 owner 检查两张卡（队友的卡不能替自己触发）
      if (!(count(u.ownerId, 'jibian_sanyuewuri') > 0 && count(u.ownerId, 'jibian_zonggongji') > 0)) return;
      // ★ 整局（整场比赛）只触发一次 —— 上一次战斗的标记随 battleInput 带进来
      const simP = typeof battle.getPlayer === 'function' ? battle.getPlayer(u.ownerId) : null;
      if (simP && simP.input && simP.input.greatSealUsed) return;
      if (battle.__greatSealUsed) return;
      battle.__greatSealUsed = true;
      battle.__greatSealBan = { playerId: u.ownerId, round: Number(battle.round) || 0 };
      const foes = (battle.enemies || []).filter((e) => e && e.alive !== false && e.s);
      if (!foes.length) return;
      let top = foes[0];
      for (const e of foes) if ((Number(e.s.maxHp) || 0) > (Number(top.s.maxHp) || 0)) top = e;
      try {
        const amount = (Number(top.hp) || Number(top.s.maxHp) || 0) + 1e6;
        battle.dealDamage(u, top, battle.makeDamage({ amount, type: 'true', canDodge: false, tags: ['jibian', 'greatseal'] }));
      } catch { /* 目标已死：忽略 */ }
      try { battle.fx('greatseal', { x: top.x, y: top.y, id: top.id, playerId: u.ownerId }); } catch { /* 不影响处决 */ }
      // 本整备期不能再部署结城理：把标记写到玩家状态上（整备期部署时读它）
      try {
        const ps = (battle.players || []).find((p) => p && p.playerId === u.ownerId);
        const round = Number(battle.round) || 0;
        if (ps) {
          ps.mem = ps.mem || {};
          ps.mem.greatSealBanRound = round;
          if (ps.input && typeof ps.input === 'object') ps.input.greatSealBanRound = round;
          for (const piece of [...(ps.board || []), ...(ps.hand || [])]) {
            const pid = String((piece && (piece.chessId || piece.id)) || '');
            if (pid.startsWith('chess_zj_60_5')) piece.greatSealBanRound = round;
          }
        }
      } catch { /* 标记失败不影响处决 */ }
    }, { priority: 20 });
  }

  // ⑯ 自爆卡车 —— 干员被击倒时对半径 1.5 格的敌人造成 4000% 攻击力的法术伤害
  if (has('jibian_zibaokache')) {
    battle.on('death', (ctx) => {
      const u = ctx && ctx.unit;
      if (!u || u.side !== 'ally' || u.kind !== 'op' || !u.s) return;
      const n = count(u.ownerId, 'jibian_zibaokache');
      if (n <= 0) return;
      const foes = battle.foesInRadius(u.x ?? 0, u.y ?? 0, 1.5, true);
      for (const e of foes) {
        for (let i = 0; i < n; i++) {
          battle.dealDamage(u, e, battle.makeDamage({ amount: (u.s.atk || 0) * 40, type: 'arts', tags: ['jibian'] }));
        }
      }
    });
  }
}
