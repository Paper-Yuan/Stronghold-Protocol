// server/match/infiniteWaves.js — 超限模拟 R16+ 无限波次与双 Boss 生成器
// 纯 ESM，独立模块，不污染常规波次逻辑。

import { weightedPick, gateOf } from './waves.js';
import { bossPoolHp } from './finalAssault.js';
import { enemyInfiniteScale, getInfiniteBossHp } from '../../shared/infiniteMode.js';
import { createRng, deriveSeed } from '../sim/rng.js';

/**
 * 判断当前轮次是否为 Boss 关
 * R16 起每 5 回合一次 Boss 战（R20, R25, R30 ...）
 * @param {number} round
 * @returns {boolean}
 */
export function isInfiniteBossRound(round) {
  const r = Number(round) || 1;
  return r >= 16 && r % 5 === 0;
}

/**
 * 判断当前轮次是否为双 Boss 关
 * R45 起 Boss 轮出现双 Boss 协同
 * @param {number} round
 * @returns {boolean}
 */
export function isInfiniteDoubleBossRound(round) {
  const r = Number(round) || 1;
  return isInfiniteBossRound(r) && r >= 45;
}

/**
 * 为超限模拟生成 R16+ 的普通怪潮
 * @param {object} gd GameData
 * @param {function} rng
 * @param {number} round
 * @returns {object} wave descriptor
 */
/**
 * 超限 Boss 档位顺序（弱 → 强）：按**实际血池** bossPoolHp(gd, id, 1, round) 排序，不再用血点表 bloodPoint。
 *
 * 以前两个口径混用（docs/proposals/OVERLIMIT.md §2 F5）：档位键读 `bloodPoint[difficulty] ?? bloodPoint.HARD ?? 0`
 * —— 该难度缺档时读成 0（等于「最弱」），而真正建池的 bossPoolHp 在缺档时退回「第一个有限值」再乘
 * bossHpMul / 人数。于是「第 n 档 = 第 n 弱的 Boss」只是当前数据恰好成立，缺档或调参后档位顺序就不再等于
 * 玩家的压力顺序。同一回合里成长因子（getInfiniteBossHp）与人数因子对所有 Boss 相同，所以排序键取本回合的
 * 池血量即可。平局按 id 兜底（确定性，与 bossWeights 的键顺序无关）。
 * @param {object} gd GameData
 * @param {Array<[string, number]>} pool bossWeights(...) 的 [id, weight] 列表
 * @param {number} round 本回合（决定池血量成长因子）
 * @returns {string[]} boss id，弱 → 强
 */
function bossTierOrder(gd, pool, round) {
  const r = Number(round) || 20;
  return (Array.isArray(pool) ? pool : [])
    .map((e) => (e && e[0]))
    .filter((id) => typeof id === 'string')
    .map((id) => ({ id, poolHp: bossPoolHp(gd, id, 1, r) }))
    .sort((a, b) => a.poolHp - b.poolHp || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((x) => x.id);
}

/** 超限第 n 次 Boss 战用池里第 n 档（弱→强，不循环），与 buildInfiniteBossWave 同一口径。 */
function pickInfiniteBoss(gd, round) {
  const hiddenPool = (gd.bossWeights(true) || []).slice();
  const pool = hiddenPool.length ? hiddenPool : (gd.bossWeights(false) || []);
  if (!pool.length) return 'boss_8';
  const order = bossTierOrder(gd, pool, round);
  const idx = Math.max(0, Math.floor((round - 20) / 5));
  return order[Math.min(order.length - 1, idx)];
}

function bossEnemyKeyOf(gd, bossId) {
  const rec = gd.boss(bossId);
  return (rec && typeof rec.enemyKey === 'string' && rec.enemyKey) || bossId;
}

/**
 * 这名领袖在本局模式下的**官方波次模板**（data/bosses.json 的 `templates[modeId].template` → data/waves.json）。
 *
 * 业主 2026-11-03：「15 轮之后的铳还会进入蓝门，路径不正确」。超限 R20+ 以前自己拼波次，首领的 `routeIndex` 指向
 * `_infiniteRoutes` 的第一条**地面路径** —— 那条折线的终点就是蓝门（[2,2]），也没有任何 `steps`，于是首领像普通怪
 * 一样一路走到蓝门、触发 leak（`_bossLeak` 直接扣团队 LP），而不是像官方首领那样在各自的巡逻点之间绕圈。
 *
 * 官方把这件事写在模板的路线里：`h07_02_s` / `h08_02_s` 这类首领模板的 routes 带 `steps:[{t:'patrol'…}]`
 * （server/sim/content/bosses.js 的 patrolLoop：「a leader / part walking patrol steps loops them (never reaches
 * the goal: 卢西恩 lpr 30, 铳, 碎铳之簧)」），终点 [1,3] / [2,2] 只在冲破巡逻循环后才成立。所以超限里要复用同一份模板，
 * 首领才会走回自己的巡逻路线。
 *
 * 取模板的规则与 server/match/waves.js 的 buildBossWave 同一套：`templates[modeId]` 优先，缺档时退回该领袖的
 * 第一个模板，再按单人 / 同盟补 `_s` 后缀。找不到就返回 null（调用方退回地面路径，行为与之前一致）。
 * @returns {{ id: string, tpl: object } | null}
 */
export function bossTemplateOf(gd, bossId) {
  if (!gd || typeof gd.boss !== 'function' || !bossId) return null;
  const rec = gd.boss(bossId);
  const map = rec && rec.templates && typeof rec.templates === 'object' ? rec.templates : null;
  const solo = String(gd.modeId || '').startsWith('mode_single');
  const waveOf = (id) => (typeof gd.wave === 'function' ? gd.wave(id) : null);
  let id = map && map[gd.modeId] && typeof map[gd.modeId].template === 'string' ? map[gd.modeId].template : null;
  if (!id && map) {
    const first = Object.values(map).find((v) => v && typeof v.template === 'string');
    if (first) id = first.template;
  }
  if (id && solo && !/_s$/.test(id) && waveOf(`${id}_s`)) id = `${id}_s`;
  if (id && !solo && /_s$/.test(id) && waveOf(id.replace(/_s$/, ''))) id = id.replace(/_s$/, '');
  let tpl = id ? waveOf(id) : null;
  if (tpl) return { id, tpl };
  // 兜底：这名领袖的 templates 缺档时，在全部波次模板里找「带这只领袖的那些」，单人 / 同盟各取自己的形态。
  const ek = (rec && typeof rec.enemyKey === 'string' && rec.enemyKey) || null;
  const ids = Object.keys((gd.raw && gd.raw.waves) || {});
  for (const key of ids) {
    if (/_s$/.test(key) !== solo) continue;
    const cand = waveOf(key);
    const list = cand && Array.isArray(cand.spawns) ? cand.spawns : [];
    if (!list.some((s) => s && s.tag === 'boss' && ek && (s.key ?? s.enemyKey) === ek)) continue;
    return { id: key, tpl: cand };
  }
  return null;
}

export function buildInfiniteNormalWave(gd, rng, round, routes = null, { withBoss = false } = {}) {
  const r = Number(round) || 16;
  // 传入 enemyScale 函数而不是固定值，实现分段式曲线
  // R1-R15: 使用终极模式的逐回合曲线
  // R16+: 在 R15 基础上使用更高的指数增长
  const scale = enemyInfiniteScale(r, (round) => gd.enemyScale(round) || { hpMul: 1, atkMul: 1, speedMul: 1 });

  // 从官方怪池中收集候选敌人
  const normalKeys = [];
  const eliteKeys = [];
  const flyKeys = [];

  const enemies = gd.raw?.enemies || {};
  // 悬赏怪的 key 集合：它们属于「带赏金出场」的那一套（choices.cards.bounty），
  // 不该被普通波次免费刷出来（业主 2026-10-19：「排除」）。
  const bountyKeys = new Set();
  for (const c of (gd.choices && Array.isArray(gd.choices.cards?.bounty) ? gd.choices.cards.bounty : [])) {
    if (c && typeof c.enemyKey === 'string') bountyKeys.add(c.enemyKey);
  }
  // 召唤子怪全集：Boss / 精英召唤出来的那些（_msf*、_vts*、枯朽之种…）。
  // 它们只在被召唤时出场，不该作为普通怪独立刷出来（业主 2026-10-19：「摒弃次数怪和 boss 附带的几个」）。
  const summonChildren = new Set();
  for (const rec of Object.values(enemies)) {
    if (!Array.isArray(rec && rec.summons)) continue;
    for (const sm of rec.summons) {
      const key = typeof sm === 'string' ? sm : (sm && (sm.enemyKey || sm.key));
      if (typeof key === 'string') summonChildren.add(key);
    }
  }
  // Boss 组件（原版模板里 tag:'part' 的那些：「斩胄之剑」「碎铳之簧」「裂管之音」…）：
  // 它们只属于某一场领袖战，不是独立的野怪（业主 2026-10-19：「等级为 boss 组件的东西不要放在普通波次里」）。
  const bossParts = new Set();
  for (const tpl of Object.values(gd.raw?.waves || {})) {
    for (const sp of (Array.isArray(tpl && tpl.spawns) ? tpl.spawns : [])) {
      const key = sp && (sp.key || sp.enemyKey);
      if (key && sp.tag === 'part') bossParts.add(key);
    }
  }
  for (const [key, e] of Object.entries(enemies)) {
    if (e.rank === 'BOSS') continue;              // BOSS 走 Boss 轮
    if (bossParts.has(key)) continue;             // Boss 组件只随领袖出场
    if (bountyKeys.has(key)) continue;            // 悬赏怪只走悬赏（不进无限波次）
    if (e.tokenOnly) continue;                    // 召唤物 / 弹体不是独立敌人
    if (summonChildren.has(key)) continue;        // 召唤子怪只由召唤者带出
    if (/_msf|_vts/.test(key)) continue;          // 次数怪（Boss 的分身 / 计数靶）同理
    // 业主 2026-10-19：「鸭爵策略出的不要加入轮次，炎佑也不要」。
    // 鸭爵是策略（choices 的鸭爵套牌）召出来的特殊单位，炎佑是盟约/阵营给玩家侧的召唤物 ——
    // 两者都不属于「这张图能出的野怪」，不能进普通波次。
    // 业主 2026-10-19：「鸭爵套牌策略召唤出的特殊单位都不要」。
    // 鸭爵套是 enemy_20xx 那一整组（鸭爵 / 高普尼克 / 流泪小子 / 圆仔 / 骇笑看客 /
    // 喷气人 / 迷路的巨像 / “遗弃者” / “墓碑” / “邪魔的利刃” / 陷落雪祀 / 纠缠藤蔓），
    // 它们是策略卡召唤出来的，不属于这张图的野怪。
    if (/^enemy_20\d\d_/.test(key)) continue;      // 鸭爵套牌
    if (/^enemy_9012_acloon/.test(key)) continue;  // “炎佑”（盟约召唤物）
    // 飞行判定与 waves.js 的 isFlyKey 一致：真实数据把 motion 放在 stats 里（e.motion 是旧字段，永远是 undefined）
    const st = e.stats || {};
    if (e.isFlyEnemy === true || st.motion === 'FLY' || e.motion === 'FLY') flyKeys.push(key);
    else if (e.rank === 'ELITE') eliteKeys.push(key);
    else normalKeys.push(key);
  }

  // 兜底保护：这三条只在怪池被过滤空时才走到（数据没加载 / 全是 BOSS）。以前写的是
  // enemy_1001_sgrunt / enemy_1008_shield / enemy_1027_flyfish —— 这三个 key 在 data/enemies.json 里
  // 一个都不存在，真走到兜底会刷出「不存在的敌人」（2026-10-17 审计发现）。
  if (!normalKeys.length) normalKeys.push('enemy_1000_gopro_2');
  if (!eliteKeys.length) eliteKeys.push('enemy_1006_shield');
  if (!flyKeys.length) flyKeys.push('enemy_1005_yokai');

  const pickKey = (arr) => arr[Math.floor(rng() * arr.length)];

  // 业主 2026-10-19：「无限普通轮次的出怪逻辑改为从七种类的战术特训敌人中先随机选 3，
  // 再以普通/精英 2:8 的形式分配，怪的数量也随波次缓慢增加」。
  //
  // 七类 = 飞行 / 频次 / 损伤 / 持续 / 隐匿 / 折射 / 护障（data/choices.json 的战术特训系列）。
  // 每轮随机抽 3 类，再从每类里抽 1 只；其中 20% 是普通、80% 是精英（不够就回退）。
  const TACTIC_KINDS = [
    ['enemy_1005_yokai', 'enemy_1040_bombd', 'enemy_1112_emppnt_2'],   // 飞行
    ['enemy_1195_sfyin', 'enemy_1203_sfhu', 'enemy_1207_sfji_2'],       // 频次
    ['enemy_1148_dssbr', 'enemy_1305_mhslim_2', 'enemy_10067_ftsjc'],   // 损伤
    ['enemy_1270_nhstlk', 'enemy_1267_nhpbr_2', 'enemy_1272_nhtank_2'], // 持续
    ['enemy_1019_jshoot', 'enemy_10034_cnvsax', 'enemy_1283_sgkill'],   // 隐匿
    ['enemy_1169_duphlx', 'enemy_1168_dumage_2', 'enemy_1174_duholy_2'],// 折射
    ['enemy_1355_mrfly_2'],                                             // 护障
  ];
  const pickDistinct = (arr, n) => {
    const pool = arr.slice();
    const out = [];
    for (let i = 0; i < n && pool.length; i++) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    return out;
  };
  // 业主 2026-10-20 定稿（替换前面几版）：
  //   · 每回合都重新从七个池子随机抽 **3 个池子**
  //   · 池子里的怪 **全部摊平**，按 普通:精英 = **4:6** 逐只抽
  //   · 一局出 **6–7 种** 怪（3 池最多 9 只候选，抽够 6–7 种）
  //   · **单种数量** 从 R16 的 3 只，随波次慢慢升到 5–6 只
  const pickedKinds = pickDistinct(TACTIC_KINDS, 3);
  const candidates = [...new Set(pickedKinds.flat())];
  const isElite = (k) => (enemies[k]?.rank || 'NORMAL') !== 'NORMAL';
  const normalPool = candidates.filter((k) => !isElite(k));
  const elitePool = candidates.filter(isElite);

  // 单种数量：R16 = 3 只，每 6 轮 +1，上限 6（R34 左右摸到 6）
  const perKind = Math.min(6, 3 + Math.floor((r - 16) / 6));
  // 本轮的种类数：6 或 7（不超过候选数）
  const kindCount = Math.min(candidates.length, rng() < 0.5 ? 6 : 7);

  // 4:6 落在**挑种类**这一步：先从普通池挑约 40%，剩下的从精英池补。
  // 一边不够就从另一边补足，保证种类数严格等于 kindCount，不会多出来。
  const wantNormal = Math.min(normalPool.length, Math.max(0, Math.round(kindCount * 0.4)));
  const wantElite = Math.min(elitePool.length, kindCount - wantNormal);
  const lineupKinds = [
    ...pickDistinct(normalPool, wantNormal),
    ...pickDistinct(elitePool, wantElite),
  ];
  // 两边都不够（候选本身就少）：从剩下的候选里补齐
  if (lineupKinds.length < kindCount) {
    const rest = candidates.filter((k) => !lineupKinds.includes(k));
    lineupKinds.push(...pickDistinct(rest, kindCount - lineupKinds.length));
  }

  // 每种出 perKind 只，洗牌交错
  const lineup = [];
  for (const k of lineupKinds) {
    const fly = !!(enemies[k] && (enemies[k].isFlyEnemy === true || (enemies[k].stats || {}).motion === 'FLY'));
    for (let i = 0; i < perKind; i++) lineup.push({ key: k, fly });
  }
  // 洗牌：种类交错出现，不会「前 8 只全是同一种」
  for (let i = lineup.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [lineup[i], lineup[j]] = [lineup[j], lineup[i]];
  }

  const spawns = [];
  let curTime = 2.0;
  // Boss 轮（业主 2026-10-19）：这不是「最终攻势」，而是「有 Boss 的特殊普通轮次」——
  // 普通波次照旧，额外在中间放一只领袖，打完它就开词条三选一（match/relicDraft.js）。用普通战场的路径与矩形，
  // 不建共享血池、没有加时、不分场，所以不需要 FINAL_ASSAULT 那一套。
  let bossSpawn = null;
  if (withBoss) {
    const bossId = pickInfiniteBoss(gd, r);
    bossSpawn = {
      time: 6.0,
      enemyKey: bossEnemyKeyOf(gd, bossId),
      // tag:'boss' 让 sim 把它标成 isBoss（视觉/血条）；这里**不绑共享血池**，
      // 因为它走的是普通战斗（spec.kind === 'normal'，没有 sharedBoss）。
      tag: 'boss',
      routeIndex: 0,
      count: 1,
      interval: 0,
      // 业主 2026-10-19：「20 轮之后的所有 boss 轮次血量不对」——
      // 以前直接用普通怪的 scale.hpMul（基础 12 万 × 4.57 ≈ 55 万），
      // 而 Boss 的血点口径是 bossPoolHp（R20 的 280 万），差了 5 倍。
      // 现在把「Boss 池血量 ÷ 基础血量」作为 hpMul，让普通战斗里的领袖也有 Boss 级血量。
      mods: {
        hpMul: (() => {
          const base = gd.enemy(bossEnemyKeyOf(gd, bossId));
          const baseHp = base && base.stats && base.stats.maxHp ? base.stats.maxHp : 0;
          if (!(baseHp > 0)) return scale.hpMul;
          const poolHp = bossPoolHp(gd, bossId, 1, r);
          return Math.max(scale.hpMul, poolHp / baseHp);
        })(),
        atkMul: scale.atkMul, speedMul: scale.speedMul, defMul: scale.defMul, resMul: scale.resMul,
      },
      preview: { gate: gateOf(routes && routes[0] ? routes[0].start : null, false), fly: false, elite: true, boss: true },
    };
    spawns.push(bossSpawn);
  }
  for (let i = 0; i < lineup.length; i++) {
    const isFly = lineup[i].fly;
    const enemyKey = lineup[i].key;
    const isElite = eliteKeys.includes(enemyKey);

    // 上下路要均匀（业主 2026-10-19：「出怪显示应该分上下路」）：
    // 以前是 i % routes.length，而 routes 里飞行路径也占一格 —— 飞行怪落在下路、
    // 地面怪又偏向 9 行那条，结果下路 23 : 上路 12。现在按「地面路径」轮流，
    // 飞行怪只在飞行路径里取（没有就退回地面）。
    const groundIdx = [];
    const flyIdx = [];
    if (routes) routes.forEach((rt, k) => (rt && rt.motion === 'FLY' ? flyIdx : groundIdx).push(k));
    const laneList = isFly && flyIdx.length ? flyIdx : (groundIdx.length ? groundIdx : [0]);
    const routeIdx = laneList[i % laneList.length];
    spawns.push({
      time: curTime,
      enemyKey,
      routeIndex: routeIdx,
      count: 1,
      interval: 0,
      mods: {
        hpMul: scale.hpMul,
        atkMul: scale.atkMul,
        speedMul: scale.speedMul,
        // 防御 / 法抗各自一条曲线（业主：结算逻辑不同，分别做）
        defMul: scale.defMul,
        resMul: scale.resMul,
      },
      preview: {
        // 出怪预览要分上下路（业主 2026-10-19）：gate 按这条路径的起点算，
        // 不填的话 previewOf 会一律兜底成 'lower'，所有怪都显示在下路。
        gate: gateOf(routes && routes[routeIdx] ? routes[routeIdx].start : null, false),
        fly: isFly,
        elite: isElite,
        boss: false,
      },
    });

    curTime += Math.max(0.6, 2.2 - (r - 15) * 0.05);
  }

  // 战斗时限：以前这里没有 timeLimit，combat.js 兜底成 60 秒 ——
  // 而 R16+ 最后一只怪要到 70 秒以上才出场，60 秒一到 _timeout() 把场上所有存活敌人
  // 全部记成漏怪，玩家看到的就是「怪出来了但直接结算漏怪」（业主 2026-10-19）。
  // 现在按出怪节奏算：最后一只的出场时间 + 走完全程的余量。
  const lastSpawn = spawns.length ? Math.max(...spawns.map((x) => Number(x.time) || 0)) : 0;
  const march = 60;   // 从出生点走到终点 + 战斗收尾的余量
  return {
    round: r,
    timeLimit: Math.ceil(lastSpawn + march),
    spawns,
    // 路径**必须来自这一张地图**（业主 2026-10-18：「怪的波次只选择这个地图能出的」）。
    // 以前这里硬编码了三条坐标（[16,2]、[18,5]…），全都在 NORMAL_RECT(9..12, 0..10) 之外，
    // 而且缺 start/end —— normalizeRoute 得到 { start: null, end: null }，怪根本没有出生点，
    // 于是 R16+ 一只怪都刷不出来、回合空转后直接进结算（同时还把「完美作战」判成失败扣 LP）。
    // 现在只接受调用方传进来的 real routes（由 phase 代码从当前 stage / wave 取）；拿不到就不给路径，
    // 让上层用一个「不会静默失败」的明确错误，而不是刷出一堆没有起点的怪。
    routes: Array.isArray(routes) && routes.length ? routes : [],
    scale,
  };
}

/**
 * 为超限模拟生成 R16+ 的 Boss 关
 * @param {object} gd GameData
 * @param {function} rng
 * @param {number} round
 * @returns {object}
 */
export function buildInfiniteBossWave(gd, rng, round, routes = null, opts = {}) {
  const r = Number(round) || 20;
  // 原版是**两个** Boss 池：普通 Boss 轮（bossWeights，HARD 78 万~210 万）与隐秘核心
  // （hiddenBossWeights，280 万~380 万）。超限以前抽的是普通池，于是 R20 抽到 78 万的猩红血钻、
  // R25 又抽到 210 万的昆图斯 —— 需求曲线在 3 倍之间乱跳。业主 2026-10-17：「无限 Boss 只保留更难的池」，
  // 所以这里改用隐秘核心池；万一某个模式的隐秘池是空的，才退回普通池（不会变成没有 Boss）。
  const hiddenPool = (gd.bossWeights(true) || []).slice();
  const pool = hiddenPool.length ? hiddenPool : (gd.bossWeights(false) || []);
  // 池内按**实际血池**从弱到强排序，再按「本场第几次 Boss 战」取档 —— 曲线单调往上，不再靠抽签。
  // 口径与理由见 bossTierOrder：以前按 bloodPoint 静态血点排序，缺档 / 调参后与真实压力不同序（F5）。
  const order = bossTierOrder(gd, pool, r);
  // 业主 2026-10-17：「无限 Boss 是先简单后难」。第 n 次 Boss 战取第 n 档；**不循环**——档位用完之后一直停在
  // 最强的那一个，后面靠 getInfiniteBossHp 的逐回合成长继续加硬。以前用 `bossIndex % pool.length` 会回环，
  // R35 又从最弱的 280 万开始，曲线呈锯齿（实测 R20→R35：2.8M → 3.6M → 3.8M → 2.8M）。
  const tierOf = (i) => order[Math.min(order.length - 1, Math.max(0, i))];
  const bossIndex = Math.max(0, Math.floor((r - 20) / 5));   // R20→0, R25→1, R30→2 …
  const primaryBoss = order.length ? tierOf(bossIndex) : 'boss_8';
  const isDouble = isInfiniteDoubleBossRound(r);
  // 业主 2026-10-21：双 Boss 轮分两阶段打。opts.phase=1 只出主 Boss，2 只出副 Boss。
  const phase = opts.phase === 2 ? 2 : 1;

  // 双 Boss 轮（R45+）：主 Boss 用当前档，副 Boss 用**次强**那一档（不足两个就同款），
  // 也不回环到弱 Boss —— 双 Boss 只会让这一轮更硬，不会忽然变软。
  const secondaryBoss = isDouble
    ? (order.length > 1 ? tierOf(Math.max(0, Math.min(order.length - 2, bossIndex - 1))) : primaryBoss)
    : null;

  // 传入 enemyScale 函数而不是固定值，实现分段式曲线
  const scale = enemyInfiniteScale(r, (round) => gd.enemyScale(round) || { hpMul: 1, atkMul: 1, speedMul: 1 });

  // bossWeights 给的是 **boss id**（boss_9），不是敌人 key（enemy_9017_achunt_2）。
  // 以前直接把 boss id 当 enemyKey 塞进 spawns —— sim 找不到这个敌人，客户端也查不到模型，
  // 于是 R20 的 Boss「完全没显示美术素材、进战后无模型」（业主 2026-10-19）。
  const enemyKeyOf = (bossId) => {
    const rec = gd.boss(bossId);
    return (rec && typeof rec.enemyKey === 'string' && rec.enemyKey) || bossId;
  };

  /**
   * 本阶段真正在场的那名领袖（业主 2026-11-03「先打一个，先打完第一个出切屏再打第二个」）：
   * 双 Boss 轮第一阶段 = 主档、第二阶段 = 副档。**第二个首领在第二阶段开始之前一只都不刷** ——
   * 它的随从 / 部件 / 召唤物同样只在第二阶段出场，否则「先打一个」的第一阶段场上会先冒出另一只首领的部件。
   */
  const phaseBoss = phase === 2 && isDouble && secondaryBoss ? secondaryBoss : primaryBoss;

  /**
   * 路径表（业主 2026-11-03「15 轮之后的铳还会进入蓝门，路径不正确」）：**官方模板的 routes 在前、索引原样保留**，
   * 本图的地面路径（`_infiniteRoutes` 的结果）接在后面。
   *
   * 以前整张波次只有一份地面路径表，领袖的 routeIndex 固定是 0 —— 那是普通怪走的那条折线，终点就是蓝门 [2,2]，
   * 也没有任何 `steps`。于是首领沿普通路线一路走进蓝门触发 leak（`_bossLeak` 直接扣团队 LP），而不是像官方首领那样
   * 在巡逻点之间绕圈（roster：卢西恩 / 铳 / 碎铳之簧，server/sim/content/bosses.js 的 patrolLoop）。现在首领与模板
   * 自带的随从都按模板里的 routeIndex 取路线，模板里没有的召唤物才退回地面路径。
   */
  const tpls = [];
  const addTpl = (t) => {
    if (!t || !t.tpl) return null;
    // 同一份模板只进表一次（双 Boss 轮的两个档位可能是同一个领袖）：复用它已有的 base 偏移
    const dup = tpls.find((x) => x.id === t.id);
    if (dup) return dup;
    const base = tpls.reduce((n, x) => n + (Array.isArray(x.tpl.routes) ? x.tpl.routes.length : 0), 0);
    const entry = { ...t, base };
    tpls.push(entry);
    return entry;
  };
  // 只把**本阶段**领袖的模板放进路线表：上一阶段 / 下一阶段的模板与路线都不参与这一阶段（两阶段之间由预警切屏隔开）
  const phaseTpl = addTpl(bossTemplateOf(gd, phaseBoss));
  const routeTable = [];
  for (const t of tpls) for (const rt of (Array.isArray(t.tpl.routes) ? t.tpl.routes : [])) routeTable.push(rt);
  const groundBase = routeTable.length;
  const ground = (Array.isArray(routes) ? routes : []).filter(Boolean);
  for (const rt of ground) routeTable.push(rt);
  /** 模板内的一条路线 → 这张波次里的绝对索引（模板没有这条时用 `fallback`）。 */
  const tplRouteIndex = (t, idx, fallback) => (
    t && Number.isInteger(idx) && Array.isArray(t.tpl.routes) && idx >= 0 && idx < t.tpl.routes.length
      ? t.base + idx
      : fallback);
  /** 地面路径表里的第 i 条（一张图都没有地面路径时是 0）。 */
  const groundIndex = (i) => (ground.length ? groundBase + (i % ground.length) : 0);
  /** 模板里这名领袖自己的出生路线（`tag:'boss'` 那条 spawn 的 routeIndex）。 */
  const bossRouteOf = (t, enemyKey) => {
    const list = t && Array.isArray(t.tpl.spawns) ? t.tpl.spawns : [];
    const sp = list.find((s) => s && s.tag === 'boss' && (s.key ?? s.enemyKey) === enemyKey)
      || list.find((s) => s && s.tag === 'boss');
    return tplRouteIndex(t, sp ? sp.routeIndex : null, groundIndex(0));
  };
  const spawns = [
    {
      time: 3.0,
      enemyKey: enemyKeyOf(phaseBoss),
      // **必须有 tag:'boss'**：sim 的 spawns.js 只有看到它才把 e.bossPool 绑到共享血池上。
      // 丢了 tag → Boss 不绑血池 → 伤害不进池 → lifecycle 的 sharedBoss.hp<=0 永远不成立 →
      // 战斗挂到 timeLimit 才结束，玩家看到的就是「R20 打完卡死」（业主 2026-10-19）。
      tag: 'boss',
      // 官方模板里这名领袖自己的那条路线（巡逻循环），见上面的「路径表」
      routeIndex: bossRouteOf(phaseTpl, enemyKeyOf(phaseBoss)),
      count: 1,
      interval: 0,
      mods: {
        // Boss 的血量由 bossPoolHp 单独算，但 mods.hpMul 必须给一个有限值，
        // 否则预览 / sim 读到 undefined → NaN（业主 2026-10-19 看到的「R20 血量 NaN」）。
        hpMul: 1,
        atkMul: scale.atkMul,
        speedMul: scale.speedMul,
      },
      preview: { fly: false, elite: false, boss: true },
    },
  ];

  // Boss 的随从（data/enemies.json 的 summons + 官方模板自己的 spawns）：原版 Boss 轮的模板里会带上它们，
  // 超限是自己组波次，以前只放了 Boss 本体 —— 于是「假想敌：铳」没有碎铳之簧、
  // 「假想敌：胄」没有刺胄之弹（业主 2026-10-19：「boss 生成时也得可以使用他们的能力来招出对应子怪」）。
  // 只带**本阶段**那只首领的随从（业主 2026-11-03）：第一阶段的场上不该出现第二只首领的剑 / 锤 / 余音。
  const escorts = [];   // { key, tag, countInTotal, routeIndex|null } —— routeIndex 是这张波次里的绝对索引
  const addEscort = (key, extra = {}) => {
    if (typeof key !== 'string' || !key) return;
    const hit = escorts.find((e2) => e2.key === key);
    if (hit) {
      if (hit.routeIndex == null && extra.routeIndex != null) hit.routeIndex = extra.routeIndex;
      return;
    }
    escorts.push({ key, tag: extra.tag ?? null, countInTotal: extra.countInTotal, routeIndex: extra.routeIndex ?? null });
  };
  {
    const ek = enemyKeyOf(phaseBoss);
    // ① 数据里的 summons（胄 → 刺胄之弹、管 → 侍从…）：模板里没有它们的路线，走地面路径
    const rec = gd.enemy(ek);
    for (const sm of (rec && Array.isArray(rec.summons)) ? rec.summons : []) {
      addEscort(typeof sm === 'string' ? sm : (sm && (sm.enemyKey || sm.key)));
    }
    // ② 官方模板里的随从（铳的「碎铳之簧」只在这里 —— 它的 summons 是空的）：路线按模板里的 routeIndex 取，
    // 碎铳之簧因此也走自己的巡逻循环，而不是沿地面路径走到蓝门、把首领的【盲信之誓】连结走散。
    // **tag 必须一起带过来**：碎铳之簧这类是 tag:'part' 的部件，丢了 tag 会让客户端算出 counted=false、
    // 服务端算出 counted=true，上报的漏怪被判 'uncounted leak' 并触发重模拟（卡死）。
    const list = phaseTpl && Array.isArray(phaseTpl.tpl.spawns) ? phaseTpl.tpl.spawns : [];
    for (const sp of list) {
      const key = sp && (sp.key || sp.enemyKey);
      if (typeof key !== 'string' || key === ek) continue;
      addEscort(key, { tag: sp.tag ?? null, countInTotal: sp.countInTotal, routeIndex: tplRouteIndex(phaseTpl, sp.routeIndex, null) });
    }
  }
  escorts.forEach((esc, i) => {
    spawns.push({
      time: 4.5 + i * 1.5,
      enemyKey: esc.key,
      // 原模板的 tag（part = 部件，不计入总数、漏了不扣 LP）与 countInTotal 原样保留
      ...(esc.tag ? { tag: esc.tag } : {}),
      ...(esc.countInTotal === false ? { countInTotal: false } : {}),
      routeIndex: esc.routeIndex != null ? esc.routeIndex : groundIndex(i),
      count: 1,
      interval: 0,
      mods: { hpMul: 1, atkMul: scale.atkMul, speedMul: scale.speedMul },
      preview: { fly: false, elite: false, boss: false },
    });
  });

  // Boss 场同样要给足时限（Boss + 随从 + 收尾），否则 60 秒兜底会把还活着的 Boss 判成漏怪
  const lastBossSpawn = spawns.length ? Math.max(...spawns.map((x) => Number(x.time) || 0)) : 0;
  // 本阶段真正在场的那名领袖的官方模板：sim 靠 `opts.waveId` 找到它（server/sim/content/bosses.js 的 templateOf），
  // 再按模板路线上的 `steps:[{t:'patrol'…}]` 给首领 / 部件挂上巡逻循环 —— **没有这个 id，巡逻循环不会生效**，
  // 首领仍然会一路走到 [2,2] 的蓝门。`overrides` 也沿用模板那一份（与 waves.js 的 buildBossWave 同口径）。
  const leadTpl = phaseTpl;
  const wave = {
    round: r,
    primaryBoss,
    secondaryBoss,
    isDouble,
    // 当前波次属于第几阶段（1 = 主 Boss，2 = 副 Boss）
    bossPhase: phase,
    timeLimit: Math.ceil(lastBossSpawn + 180),
    spawns,
    // 官方模板的路线在前、本图的地面路径在后（索引表见上面的「路径表」）。以前这里只有地面路径：
    // Boss 于是沿普通怪那条折线走进蓝门（业主 2026-11-03），而且模板里的 patrol 步骤无从生效。
    routes: routeTable,
    // 本阶段领袖的官方模板 id（sim 的 patrol / branches / extraRoutes 都靠它解析；找不到模板时是 null）
    templateId: leadTpl ? leadTpl.id : null,
    overrides: leadTpl && leadTpl.tpl.overrides && typeof leadTpl.tpl.overrides === 'object' ? leadTpl.tpl.overrides : {},
    scale,
  };
  // 词缀（狂暴 / 召唤）已于 2026-11-03 按业主要求删除：只有「首领攻击 +20%」真生效，生命 +10% 被共享血池吸收、
  // 「及其随从」从未实现，而它和词条（relicsOverlimit / relicDraft）是两套互不相干的机制。
  // rng 仍留在签名里（调用点与既有测试都按这个位置传），波次本身不再抽随机。
  void rng;
  return wave;
}

/**
 * 把一份波次的敌人种类收敛到 n 种（超限模拟的前 15 回合用）。
 *
 * 业主 2026-10-17 的规则：「前面初始的 3 种怪池限制，进入无限波次时不限制怪池」。
 * 普通波次按阵营模板生成，一回合里能刷出十几种怪，前期读不出「这一波是什么套路」；
 * 这里保留波次里最先出现的 n 个种类，其余一律换成这 n 种之一（时间、数量、缩放、路线都不动），
 * 于是 R1–R15 的怪池就只有 3 种，R16 之后交给 buildInfiniteNormalWave，完全不收敛。
 * @param {object} wave buildNormalWave 的返回值
 * @param {number} n 允许的种类数
 * @param {function} rng 0..1 的随机源（与波次同一个，保持可复现）
 * @returns {object} 新的 wave（原对象不动）
 */
export function capWaveKinds(wave, n, rng) {
  const spawns = Array.isArray(wave && wave.spawns) ? wave.spawns : [];
  const keep = [];
  for (const s of spawns) {
    const key = s && s.enemyKey;
    if (!key || keep.includes(key)) continue;
    keep.push(key);
    if (keep.length >= Math.max(1, n)) break;
  }
  if (!keep.length) return wave;
  const out = spawns.map((s) => {
    if (!s || keep.includes(s.enemyKey)) return s;
    const key = keep[Math.min(keep.length - 1, Math.floor(rng() * keep.length))];
    return { ...s, enemyKey: key };
  });
  return { ...wave, spawns: out, kindCap: keep.length };
}
