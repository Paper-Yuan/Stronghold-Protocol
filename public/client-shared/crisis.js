import { enemyTargetRounds } from './crisisEnemyPlan-20261026.js';
import { ARC_ROUTES, ARC_SEASON, checkArc, isArcSelection, arcRules } from './crisisArc.js';
// shared/crisis.js — 危机合约 (the owner's design standard V1.1, 2026-10-21): the contract's tags as rules.
// Pure ESM (server + browser). The event page (static js/ui/crisisTags.js) keeps the texts and glyphs; this table keeps
// what a match needs — every route's risk per mode and the numbers of each tier — and the checks the lobby runs.
//
// 下半「重燃作战」(rules `rn1`, 2026-10-26; design: 危机合约·重燃作战-下半词条设计-20261025.md): the 上半 routes A–O
// with the changes of its table ③ (M2 left the pool), and the routes the season's fixed leaders allow (§5.7): P 护卫强化,
// Q 敌群异变, R 破绽悬赏, S 领袖强化, T 战场变化, U 协同作战 (四人), F4 循环超载. The season fixes the leaders — the
// main one is “萨米的意志” (boss_7), a second one is 假想敌：铳 (boss_2), the Hidden Core is 假想敌：铳（隐秘核心版）
// (boss_9) — so a tag of another leader is not offered at all.
//
// A selection is { mode: 'solo' | 'quad', tags: ['A1-2', 'Q3-1', …] }: a tag is a route id and a 1-based tier. Rules
// (the owner, 2026-10-21): no cap on the total and no one-pick-per-group — anything that does not conflict stacks.
// Conflicts: two tiers of one route, and two of the leader schemes L2–L5 (each sets up the leader fight its own way;
// L1 stacks with any of them since 下半). A route may need a scheme (`needs`, any of): it is offered only beside it.
// A route whose risk is null in a mode is not offered there. 单人 = a solo room, 四人 = a co-op room of exactly 4 seats;
// both run on 绝境模拟 (HARD).
//
// Enemy and map routes also need their targets in the match (`targets`): the seed decides the map and the round
// entries, so a route counts only when its enemies show up in enough rounds (or the map is its map) — crisisTargets
// checks a selection against a seed's preview (server/crisis-rn1-20261026.mjs builds it; the page shows it).
//
// 「弧光作战」(season `arc1`, 2026-11-05: shared/crisisArc.js): a selection with `season: 'arc'` is that season's —
// checkCrisis / isCrisisSelection / crisisRules hand it over, its routes (ids X…) sit in CRISIS_ROUTES beside these
// (names, risks; no targets), and the rules of a match say which season it is (crisisRulesOf).
//
// crisisRules(sel) compiles a checked selection into `fx`: one entry per picked route, its tier's numbers resolved
// (e.g. fx.A1 = { hp: 0.5 }). Absent key = route not picked. Rounds and seconds are those of the standard: rounds are
// match rounds, seconds are battle (field clock) seconds.

export const CRISIS_RULES = 'rn1';
/** The season of the open board: its name and fixed leaders (boss ids of data/bosses.json). */
export const CRISIS_SEASON = Object.freeze({ id: 'rn1', name: '重燃作战', leader: 'boss_7', second: 'boss_2', hidden: 'boss_9' });
export const CRISIS_MODES = Object.freeze(['solo', 'quad']);
export const CRISIS_DIFFICULTY = 'HARD';
export const CRISIS_QUAD_SEATS = 4;
/** 领袖登场方案: at most one of these routes. */
export const CRISIS_SCHEMES = Object.freeze(['L2', 'L3', 'L4', 'L5']);
/** Whole groups whose routes exclude each other: none since 下半 (kept for old imports). */
export const CRISIS_EXCLUSIVE = Object.freeze([]);
export const CRISIS_GROUPS = Object.freeze({
  A: '敌军规模', B: '敌方攻击', C: '敌方防护', D: '我方输出', E: '我方生存', F: '技能循环', G: '经济', H: '调度',
  I: '盟约', J: '养成', K: '布阵', L: '领袖', M: '后备与援护', N: '进攻节奏', O: '目标生命',
  P: '护卫强化', Q: '敌群异变', R: '破绽悬赏', S: '领袖强化', T: '战场变化', U: '协同作战',
});

/** Enemy keys of the targets (data/enemies.json). */
const K = Object.freeze({
  frost: 'enemy_1042_frostd', slime: 'enemy_1067_snslime', partisan: 'enemy_1081_sotisd', grail: 'enemy_1430_lrrook',
  elem: 'enemy_9007_acelem', pupp: 'enemy_9010_acpupp', toxi: 'enemy_9006_actoxi', vanguard: 'enemy_10124_uashld_2',
  phalanx: ['enemy_1169_duphlx', 'enemy_1169_duphlx_2'], dusk: ['enemy_1288_duskls', 'enemy_1288_duskls_2', 'enemy_1292_duskld'],
  tide: ['enemy_1161_tidmag', 'enemy_1161_tidmag_2'], holy: ['enemy_1174_duholy_2', 'enemy_1175_dushdo_2'], lancer: 'enemy_1072_dlancer',
  prisoners: ['enemy_1118_lidbox_2', 'enemy_1121_lifbos', 'enemy_1121_lifbos_2'],
  strong: ['enemy_1045_hammer', 'enemy_1045_hammer_2', 'enemy_1160_hvyslr', 'enemy_1160_hvyslr_2', 'enemy_1320_wdrrl_2', 'enemy_1275_dwlock_2'],
  mirror: ['enemy_1329_cbshld', 'enemy_1329_cbshld_2'],
});
const MAP = Object.freeze({ wind: 'act2autochess_m01', smoke: 'act2autochess_m03', tide: 'act2autochess_m04' });
/** Enemy targets: the keys, in at least `min` of rounds from..to of the seed's schedule (a round's entry, its normal
 *  or its elite key); `r14` also counts the Final Assault's flyer slot when that is the key. */
const foes = (keys, { from = 4, to = 13, min = 2, r14 = null } = {}) => ({ keys: [].concat(keys), from, to, min, r14 });
const SCHEME_2 = Object.freeze(['L2', 'L3', 'L4']);   // the second leader (铳) comes

const t2 = (a, b) => [a, b];
const t3 = (a, b, c) => [a, b, c];
/**
 * Routes: [id, name, solo risks | null, quad risks | null, tiers (one params object per tier; a single object = every
 * tier, a function (mode) => params = per mode), { needs, targets }].
 */
const ROWS = [
  ['A1', '源石环境：活性', [1, 2, 3], [1, 2, 3], t3({ hp: 0.25 }, { hp: 0.5 }, { hp: 0.8 })],
  ['A2', '回声前锋', [2], [2], (mode) => ({ rounds: [5, 13], delay: 6, hp: mode === 'solo' ? 0.4 : 0.25, perField: mode === 'solo' ? 3 : 2 })],
  ['A3', '第三梯队', [2], [2], (mode) => ({ rounds: [5, 13], at: 35, perField: mode === 'solo' ? 2 : 1 })],
  ['B1', '源石环境：刺激', [1, 2, 3], [1, 2, 3], t3({ atk: 0.15 }, { atk: 0.3 }, { atk: 0.5 })],
  ['B2', '远程压制', [2], [2], { range: 1, interval: 0.2 }],
  ['B3', '冲击前锋', [2], [1], { perField: 2, mul: 1.5, stun: 1.5 }],
  ['C1', '反装甲', [1, 2], [1, 2], [{ def: 100, res: 5 }, { def: 200, res: 10 }]],
  ['C2', '适应外壳', [2], [2], { period: 12, cut: 0.25 }],
  ['D1', '环境：高价值目标', [1, 2, 3], [1, 2, 3], t3({ atk: 0.1 }, { atk: 0.2 }, { atk: 0.3 })],
  ['D2', '单点疲劳', [2], [1], { from: 6, cut: 0.35, reset: 5 }],
  ['D3', '火力错峰', [3], [2], { period: 20, cut: 0.25 }],
  ['D4', '外源增幅衰减', [1, 2, 3], [1, 2, 3], t3({ keep: 0.75 }, { keep: 0.5 }, { keep: 0.25 })],
  ['E1', '源石环境：侵蚀', [1, 2], [1, 2], [{ hp: 0.15 }, { hp: 0.3 }]],
  ['E2', '医疗间歇', [2], [2], { start: 25, period: 30, dur: 6, cut: 0.6 }],
  ['E3', '复起延迟', [1], [1], { delay: 3 }],
  ['F1', '源石环境：阻抑', [1, 2, 3], [1, 2, 3], t3({ sp: 0.15 }, { sp: 0.3 }, { sp: 0.5 })],
  ['F2', '供能削弱', [2], [2], { cut: 0.5 }],
  ['F3', '首轮静默', [2], [1], { dur: 8 }],
  ['F4', '循环超载', [1], [1], (mode) => ({ dur: 30, regen: 0.3, cut: mode === 'solo' ? 0.15 : 0.1 })],
  ['G1', '预算削减', [1, 2, 3], [1, 2, 3], t3({ from: 7, cut: 1 }, { from: 7, cut: 2 }, { from: 7, cut: 3 })],
  ['G2', '延期拨款', [2], [1], { rounds: [4, 6], hold: 2, back: 7 }],
  ['G3', '集中采购税', [2], [2], { free: 3, tax: 1 }],
  ['G4', '资本冻结', [2], [2], { until: 13 }],
  ['H1', '频率限制', [1, 2, 3], [1, 2, 3], t3({ from: 4, cap: 12 }, { from: 4, cap: 9 }, { from: 4, cap: 6 })],
  ['H2', '升格管制', [2], [1], { tax: 2, free: 1 }],
  ['H3', '授衔延误', [1], [1], {}],
  ['H4', '商店封存', [1], [1], {}],
  ['H5', '流通审计', [1, 2, 3], [1, 2, 3], t3({ cap: 30 }, { cap: 22 }, { cap: 16 })],
  ['I1', '成长迟滞', [1, 2, 3], [1, 2, 3], t3({ mul: 0.8 }, { mul: 0.65 }, { mul: 0.5 })],
  ['I2', '主次协定', [2], [1], { by: 3, mul: 0.7 }],
  ['I3', '四方异盟', null, [3], {}],
  ['I4', '整备层数限流', [1, 2, 3], [1, 2, 3], t3({ cap: 40 }, { cap: 25 }, { cap: 15 })],
  ['J1', '军备配给', [1, 2, 3], [1, 2, 3], t3({ cap: 6 }, { cap: 4 }, { cap: 2 })],
  ['J2', '战地轮检', [2], [2], { from: 5, n: 2, dur: 15 }],
  ['J3', '精锐限额', [2, 3], [1, 2], [{ cap: 4 }, { cap: 3 }]],
  ['J4', '制式限流', null, [1], { team: 3, each: 1 }],
  ['J5', '维式军备管制', [2], [1], { normal: 0.25, golden: 0.4 }],
  ['J6', '消耗品配给', [1, 2], [1, 2], [{ cap: 4 }, { cap: 2 }]],
  ['K1', '环境：交战区', [1, 2], [1, 2], [{ cap: 7 }, { cap: 6 }]],
  ['K2', '固定封锁', [1], [1], {}],
  ['K3', '疏散阵型', [1], [1], { adj: 3, dur: 10, cut: 0.15 }],
  ['K4', '统筹部署', null, [2], { cut: 6 }],
  ['L1', '王权高压', [2, 3], [2, 3], [{ hp: 0.25, aspd: 10 }, { hp: 0.4, aspd: 20 }]],
  ['L2', '双首并临', [3], [3], { hp: 0.65 }],
  ['L3', '第二号令', [2], [2], { at: 40, below: 0.5, hp: 0.8, hp2: 0.55 }],
  ['L4', '双战区：锁链', null, [3], { hp: 0.6, gap: 0.2, cut: 0.3, atk: 0.2 }],
  ['L5', '交叉追猎', null, [3], { hp: 0.6, swap: 30 }],
  ['M1', '后备封存', [2], null, { hand: 7 }],
  ['M3', '援护限额', null, [1], { helpers: 1 }],
  ['M4', '轮值支援', null, [1], { dur: 10, cut: 0.1 }],
  ['M5', '互援试炼', null, [2], { rounds: [6, 10], dur: 40 }],
  ['N1', '反机动', [1], [1], { move: 0.2 }],
  ['N2', '猝发攻势', [1], [1], { rounds: [4, 13], cut: 0.2 }],
  ['N3', '刻不容缓', [1], [1], { cut: 0.1 }],
  ['O1', '最后防线', [1], [1], { cap: 10 }],
  ['O2', '共同命运', null, [1], { keep: 0.75 }],
  ['O3', '同生共死', null, [1, 3], [{ saves: 1 }, { saves: 0 }]],
  // ---- 下半 ----
  ['P1', '冰晶殉爆', [1, 2], [1, 2], (mode) => [{ hp: 0.4, blast: 2.5 }, { hp: 0.4, blast: 2.5, add: mode === 'solo' ? 2 : 1 }]],
  ['P2', '盾卫号召', [2], [2], { layer: 0.06, layers: 4, vuln: 0.1, dur: 8, coop: 12, coopShare: 0.15, windows: 2 }],
  ['P3', '圣杯共担', [1, 2], [1, 2], t2({ share: 0.15, vuln: 0.2, dur: 6, radius: 1.7 }, { share: 0.25, hp: 0.25, vuln: 0.2, dur: 6, radius: 1.7 }), { needs: ['S3'] }],
  ['Q1', '寒潮编队', [1, 2, 3], [1, 2, 3], t3({ hp: 0.3 }, { hp: 0.3, radius: 3 }, { hp: 0.3, radius: 3, aspd: -0.6 }), { targets: foes(K.frost, { r14: K.frost }) }],
  ['Q2', '寄生蔓延', [1, 2], [1, 2], t2({ elem: 1.45 }, { elem: 1.45, hp: 0.3, ratio: 0.4 }), { targets: foes(K.elem, { from: 8 }) }],
  ['Q3', '中坚列阵', [1, 2], [1, 2], t2({ cut: 0.15, radius: 1.5 }, { cut: 0.15, radius: 1.5, regen: 300 }), { targets: foes(K.vanguard, { from: 8 }) }],
  ['Q4', '方阵重整', [1, 2], [1, 2], t2({ def: 250 }, { def: 250, squad: 0.5 }), { targets: foes(K.phalanx) }],
  ['Q5', '余烬复燃', [1, 2], [1, 2], t2({ revive: 8 }, { revive: 8, hits: 7, guardHits: 14 }), { targets: foes(K.dusk) }],
  ['Q6', '蚀裂连锁', [1, 2], [1, 2], t2({ radius: 1.2 }, { radius: 1.2, dur: 12 }), { targets: foes(K.toxi, { from: 8 }) }],
  ['Q7', '潮涌术阵', [1, 2], [1, 2], (mode) => [{ ratio: 1 }, { ratio: 1, extra: mode === 'solo' ? 2 : 1, at: 20 }], { targets: foes(K.tide) }],
  ['Q8', '伙友护影', [1, 2], [1, 2], t2({ radius: 1.5 }, { radius: 1.5, cut: 1.6, together: true }), { targets: foes(K.holy, { from: 8 }) }],
  ['Q9', '穿刺突进', [1, 2], [1, 2], t2({ move: 0.7 }, { move: 0.7, hp: 0.2, pairs: true }), { targets: foes(K.lancer, { from: 8 }) }],
  ['R1', '再生残响', [2], [2], { shield: 7, reborn: 12, vuln: 0.15, dur: 5, radius: 2 }, { targets: foes(K.pupp, { from: 8 }) }],
  ['R2', '暴动预告', [1, 2], [1, 2], t2({ hits: 3, sp: 5, cap: 15 }, { hits: 3, atk: 0.65, sp: 5, cap: 15 }), { targets: foes(K.prisoners) }],
  ['R3', '强敌露隙', [2], [2], (mode) => ({ bat: 0.15, vuln: 0.25, dur: mode === 'solo' ? 6 : 8, gap: 15 }), { targets: foes(K.strong) }],
  ['R4', '破阵悬赏', [1], [1], { rounds: [7, 13], hp: 0.25, sp: 10, heal: 0.1, giftSp: 15, giftHeal: 0.15 }],
  ['R5', '镜卫重燃', [1], [1], { idle: 5, layers: 20, vuln: 0.2 }, { targets: foes(K.mirror, { from: 8 }) }],
  ['S1', '最终之罚重燃', [1], null, { cd: 24 }, { needs: SCHEME_2 }],
  ['S2', '冰原狂潮', [1, 2], [1, 2], t2({ icd: 30, cd: 50 }, { icd: 30, cd: 50, targets: 2 })],
  ['S3', '护卫合流', [1, 2], [1, 2], t2({ share: 0.5 }, { share: 1 }), { needs: SCHEME_2 }],
  ['S4', '同步共鸣', [2], [2], { period: 30, gap: 0.15, cut: 0.25, cutDur: 10, vuln: 0.15, vulnDur: 8 }, { needs: SCHEME_2 }],
  ['S5', '接力号令', [1, 2], [1, 2], t2({}, { below: 0.6, at: 30 }), { needs: ['L3'] }],
  ['S6', '双首破局', [1], [1], (mode) => ({ sp: 20, shield: mode === 'solo' ? 0.15 : 0.2, shieldDur: 10, after: 20, aspd: 10 }), { needs: ['L2', 'L3'] }],
  ['T1', '风向突变', [1, 2], [1, 2], t2({ from: 40, every: 40, dur: 10 }, { from: 25, every: 25, dur: 10 }), { targets: { stages: [MAP.wind] } }],
  ['T2', '烟幕中断', [1, 2], [1, 2], t2({ from: 40, every: 40, dur: 8 }, { from: 25, every: 25, dur: 8 }), { targets: { stages: [MAP.smoke] } }],
  ['T3', '潮汐回落', [1, 2], [1, 2], t2({ from: 40, every: 40, dur: 10 }, { from: 30, every: 30, dur: 12 }), { targets: { stages: [MAP.tide] } }],
  ['T4', '重燃梯队', [1, 2], [1, 2], (mode) => [{ rounds: [10, 13], share: 0.3, at: 30 }, { rounds: [8, 13], share: 0.3, at: 30, extra: mode === 'solo' ? 2 : 1 }]],
  ['T5', '寒风停歇', [1, 2], [1, 2], t2({ mul: 1.5 }, { off: true })],
  ['U1', '分线承压', null, [2], { rounds: [7, 13], at: 20, n: 2, each: 2 }],
  ['U2', '拼场轮压', null, [2], { from: 20, every: 30, dur: 12, aspd: 20 }],
  ['U3', '联防迟援', null, [1], { delay: 4 }],
  ['U4', '援护回响', null, [1], { hp: 0.2, sp: 10, cut: 0.1, dur: 10 }],
];

/** id → { id, g, name, risk: { solo, quad }, needs, targets, params(mode, tier) } (弧光作战's X… routes included) */
export const CRISIS_ROUTES = Object.freeze(Object.fromEntries([...ROWS.map(([id, name, solo, quad, tiers, more = {}]) => [id, Object.freeze({
  id, g: id[0], name, risk: Object.freeze({ solo: solo && Object.freeze(solo), quad: quad && Object.freeze(quad) }),
  needs: more.needs ? Object.freeze(more.needs.slice()) : null,
  targets: more.targets ? Object.freeze(more.targets) : null,
  params(mode, tier) {
    const t = typeof tiers === 'function' ? tiers(mode) : tiers;
    return { ...(Array.isArray(t) ? t[tier - 1] : t) };
  },
})]), ...Object.entries(ARC_ROUTES)]));

/** Is a selection (checked or not) one of 弧光作战? */
export const isArcCrisis = (sel) => !!sel && typeof sel === 'object' && sel.season === 'arc';
/** The rules id of a selection: 'arc1' for 弧光作战, else this board's (CRISIS_RULES). */
export const crisisRulesOf = (sel) => (isArcCrisis(sel) ? ARC_SEASON.id : CRISIS_RULES);

const TAG_RE = /^([A-U][1-9])-([1-3])$/;

/** A tag id of a mode: { id, route, tier, lv } or null when the route / tier is not offered there. */
export function crisisTag(mode, id) {
  const m = typeof id === 'string' ? TAG_RE.exec(id) : null;
  const route = m ? CRISIS_ROUTES[m[1]] : null;
  const risks = route && CRISIS_MODES.includes(mode) ? route.risk[mode] : null;
  const tier = m ? Number(m[2]) : 0;
  if (!risks || tier < 1 || tier > risks.length) return null;
  return { id, route, tier, lv: risks[tier - 1] };
}

/** Two tags that cannot be picked together (a route's own tiers; two leader schemes). */
export function crisisConflict(a, b) {
  if (!a || !b || a.id === b.id) return false;
  return a.route === b.route || (CRISIS_SCHEMES.includes(a.route.id) && CRISIS_SCHEMES.includes(b.route.id))
    || (a.route.g === b.route.g && CRISIS_EXCLUSIVE.includes(a.route.g));
}

/** A route's `needs` against the picked route ids: null when met (or none), else the ids it waits for. */
export function crisisNeeds(route, pickedIds) {
  if (!route || !route.needs) return null;
  return route.needs.some((id) => pickedIds.includes(id)) ? null : route.needs.slice();
}

/**
 * The checked form of a selection, or null when it is malformed, names a tag the mode does not offer, repeats one,
 * holds a conflict or a route without the scheme it needs. Tags come back sorted; `total` = Σ risk.
 * @returns {{ mode: 'solo'|'quad', tags: string[], total: number } | null}
 */
export function checkCrisis(sel) {
  if (!sel || typeof sel !== 'object' || Array.isArray(sel)) return null;
  if (isArcCrisis(sel)) return checkArc(sel);
  const { mode, tags } = sel;
  if (!CRISIS_MODES.includes(mode) || !Array.isArray(tags) || tags.length > ROWS.length) return null;
  const picked = [];
  for (const id of tags) {
    const t = crisisTag(mode, id);
    if (!t || picked.some((p) => p.id === id || crisisConflict(p, t))) return null;
    picked.push(t);
  }
  const ids = picked.map((t) => t.route.id);
  if (picked.some((t) => crisisNeeds(t.route, ids))) return null;
  picked.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { mode, tags: picked.map((t) => t.id), total: picked.reduce((n, t) => n + t.lv, 0), ...(ids.includes('O3') ? { o3Rules: 2 } : {}) };
}

/** Wire check of room.create's `crisis` field (shared/protocol.js): the shape only — checkCrisis decides. */
export function isCrisisSelection(v) {
  if (isArcCrisis(v)) return isArcSelection(v);
  return !!v && typeof v === 'object' && !Array.isArray(v) && CRISIS_MODES.includes(v.mode) && Array.isArray(v.tags)
    && v.tags.length <= ROWS.length && v.tags.every((t) => typeof t === 'string' && TAG_RE.test(t));
}

/** A 32-bit 开局种子 (1 … 2³²−1; 0 means "none"). */
export const isCrisisSeed = (v) => Number.isInteger(v) && v > 0 && v <= 0xffffffff;

/**
 * How many rounds of a seed's schedule hold a route's enemy targets. `preview` = { stageId, picks } (picks[r] =
 * { key, normal, elite } of round r, server/crisis-rn1-20261026.mjs crisisPreview). Map routes: 1 when the map is theirs.
 */
export function crisisTargetCount(route, preview) {
  const tg = route && route.targets;
  if (!tg) return Infinity;
  if (!preview || typeof preview !== 'object') return 0;
  if (tg.stages) return tg.stages.includes(preview.stageId) ? 1 : 0;
  const picks = Array.isArray(preview.picks) ? preview.picks : [];
  const has = (p) => !!p && tg.keys.some((k) => k === p.key || k === p.normal || k === p.elite);
  let n = 0;
  for (let r = tg.from; r <= tg.to; r++) if (has(picks[r])) n++;
  if (tg.r14 && picks[14] && picks[14].elite === tg.r14) n = Math.max(n, tg.min);
  return Math.max(n, enemyTargetRounds(route, preview.seed).length);
}

/** The rounds of a seed's schedule holding a route's enemy targets (14: the Final Assault's slot); [] for map routes. */
export function crisisTargetRounds(route, preview) {
  const tg = route && route.targets;
  if (!tg || tg.stages || !preview || !Array.isArray(preview.picks)) return [];
  const has = (p) => !!p && tg.keys.some((k) => k === p.key || k === p.normal || k === p.elite);
  const out = [];
  for (let r = tg.from; r <= tg.to; r++) if (has(preview.picks[r])) out.push(r);
  if (tg.r14 && preview.picks[14] && preview.picks[14].elite === tg.r14) out.push(14);
  return [...new Set([...out, ...enemyTargetRounds(route, preview.seed)])].sort((a, b) => a - b);
}

/** Does a route have its targets in this seed's match? (routes without targets always do) */
export function crisisHasTargets(route, preview) {
  const tg = route && route.targets;
  return !tg || crisisTargetCount(route, preview) >= (tg.stages ? 1 : tg.min);
}

/** The routes of a selection whose targets the seed's match lacks ([] = every tag counts). */
export function crisisMissingTargets(sel, preview) {
  const c = checkCrisis(sel);
  // 弧光作战: every enemy of the season comes in every match (shared/crisisArc.js ARC_ROSTER)
  if (!c || c.season === 'arc') return [];
  return [...new Set(c.tags.map((id) => crisisTag(c.mode, id).route))].filter((r) => !crisisHasTargets(r, preview)).map((r) => r.id);
}

/**
 * The rules of a selection: { mode, tags, total, fx } with fx[routeId] = its tier's numbers (+ `tier`), or null when
 * the selection does not check.
 */
export function crisisRules(sel) {
  if (isArcCrisis(sel)) return arcRules(sel);
  const c = checkCrisis(sel);
  if (!c) return null;
  const fx = {};
  for (const id of c.tags) {
    const t = crisisTag(c.mode, id);
    fx[t.route.id] = { ...t.route.params(c.mode, t.tier), tier: t.tier };
  }
  return { ...c, fx };
}

/** Is `r` inside an inclusive [from, to] round window (a params `rounds` pair)? */
export const inRounds = (pair, r) => Array.isArray(pair) && r >= pair[0] && r <= pair[1];
