// tools/playsets-data.mjs — 我方三个玩法（湮灭 / 炸惊 / 超限）在**规程（act3autochess）**下的内容派生，纯函数。
//
// 背景（handoff/regulation-playsets/DESIGN.md §2，业主 2026-12-06 裁决）：三个玩法要在第三期下也能玩。玩法 research
// （15 / 17 / 18 / 19 / 20 / 21 号）是按盟约写的 —— 回合表引用 act1/act2 关卡、地图引用盟约 8 张、盟约引用 lateranoShip 等
// 规程不加载的 id，直接放开 `OURS_PLAY_SETS` 会报 100+ integrity error。这里不做 id 映射，而是**按本版本的官方骨架派生**：
//
//   · 模式回合表  = 本版本同队型官方绝境模式的 rounds（关卡 / 领袖模板都是本版本的），玩法自己的时长、SP 标记叠上去；
//   · 地图表      = 本版本该官方模式的 stages；
//   · 盟约表      = 本版本该官方模式的 activeBondIds + 玩法新增盟约（zjOnly / annOnly）；
//   · 领袖权重    = 从派生出的 rounds 现算；
//   · 内容记录    = 按「本版本有没有这个 charId / bondId」过滤，丢掉的**逐条列出**（不静默）。
//
// 默认版本（盟约四期）不走这里：buildConfig 的 IS_DEFAULT 分支原样并入 research，字节不变。

/** 模式对象里「由本版本官方骨架决定」的键（派生时整体替换，不从 research 抄）。 */
export const SKELETON_KEYS = Object.freeze(['rounds', 'stages', 'activeBondIds', 'bossWeights', 'hiddenBossWeights', 'spRounds', 'lastRound', 'bossRound', 'hiddenRound']);

/**
 * 规程单人绝境 id（mode_single_15..20 共六档，sortId 最小者）—— 与 server/match/gamedata.js abyssModeIdOf 同一答案。
 * 这里不 import 引擎（tools 只依赖 shared），按同一规则就地算一遍。
 */
function abyssModeIdOf(modes, solo) {
  const legacy = solo ? 'mode_single_abyss' : 'mode_multi_abyss';
  if (modes[legacy] && modes[legacy].difficulty === 'ABYSS') return legacy;
  const prefix = solo ? 'mode_single_' : 'mode_multi_';
  return Object.keys(modes)
    .filter((id) => id.startsWith(prefix) && modes[id] && modes[id].difficulty === 'ABYSS' && id !== legacy)
    .sort((a, b) => (Number(modes[a].sortId) - Number(modes[b].sortId)) || (a < b ? -1 : 1))[0] || null;
}

/**
 * 派生一个玩法模式对象：research 的模式记录（玩法字段）+ 本版本官方骨架（回合 / 地图 / 盟约 / 领袖）。
 *
 * 回合表规则：
 *   湮灭  20 回合：R1–R14 取官方 R1–R14；R15–R18 取官方 R11–R14（h 关，115 s）；R19 = 官方 R14 的最终攻势（boss），
 *         R20 = 官方 R15 的隐秘核心（hidden）。—— 与默认版 research 15 的形状同构（那里 R15–R18 是 h02–h05）。
 *   炸惊  15 回合：R1–R15 逐回合取官方 R1–R15（单人 R15 = mode_single_20 的 R15，保 hidden 终局 —— Lead 2026-12-06 批）。
 *         isSpPrepare 换成玩法自己的（spPhaseKinds 的回合），combatTimeLimit 换成玩法自己的。
 * 敌人数值表（enemyScale）、经济（economy）、奖励（rewardOffer）等玩法字段原样从 research 抄。
 *
 * @param {any} researchMode docs/research/15 或 17 的模式对象
 * @param {'annihilation' | 'zhajing'} kind
 * @param {{ modes: Record<string, any>, stages: Record<string, any>, bosses: Record<string, any> }} version 本版本的官方产物
 * @param {boolean} solo
 * @param {{ warn: (msg: string) => void, extraBonds?: string[] }} io extraBonds：玩法自己的、此刻还没并进 bonds 的盟约 id
 * @returns {{ mode: any, report: { dropped: string[], notes: string[] } }}
 */
export function derivePlaySetMode(researchMode, kind, version, solo, { warn = () => {}, extraBonds = [] } = {}) {
  const modes = version.modes;
  const skeletonId = abyssModeIdOf(modes, solo);
  if (!skeletonId) throw new Error(`play set ${kind}: this version has no ${solo ? 'solo' : 'co-op'} 绝境 official mode to derive from`);
  const sk = modes[skeletonId];
  const report = { dropped: [], notes: [] };
  const total = kind === 'annihilation' ? 20 : 15;
  const rounds = {};
  const pick = (r) => {
    const src = kind === 'annihilation' ? (r <= 14 ? r : r <= 18 ? r - 4 : r === 19 ? 14 : 15) : Math.min(r, 15);
    const row = sk.rounds[String(src)];
    if (!row) throw new Error(`play set ${kind}: ${skeletonId} has no round ${src}`);
    return { ...row };
  };
  for (let r = 1; r <= total; r++) {
    const row = pick(r);
    if (kind === 'zhajing') {
      row.isSpPrepare = researchMode.spPhaseKinds && Object.hasOwn(researchMode.spPhaseKinds, String(r));
      const lim = researchMode.combatTimeLimit && researchMode.combatTimeLimit[String(r)];
      if (typeof lim === 'number' && lim > 0 && !row.isBoss) row.combatTimeLimit = lim;
    } else {
      // 湮灭：机变轮次由玩法自己的 spRounds 决定（R3/9/11/13/15/17，蚀流 5 延到 R29），不抄骨架的 R6/R9
      const sp = Array.isArray(researchMode.spRounds) ? researchMode.spRounds.includes(r) : row.isSpPrepare;
      row.isSpPrepare = !!sp && !row.isBoss && !row.isHidden;
      const lim = researchMode.combatTimeLimit && researchMode.combatTimeLimit[String(r)];
      if (typeof lim === 'number' && lim > 0 && !row.isBoss) row.combatTimeLimit = lim;
    }
    rounds[r] = row;
  }
  const isBoss = (r) => rounds[r].isBoss === true;
  const isHidden = (r) => rounds[r].isHidden === true;
  const lastRound = Math.max(...Object.keys(rounds).map(Number).filter((r) => !isHidden(r)));
  const bossRound = Math.max(...Object.keys(rounds).map(Number).filter((r) => isBoss(r) && !isHidden(r)));
  const hiddenRound = Object.keys(rounds).map(Number).find(isHidden) ?? null;
  // 领袖权重：从派生出的 rounds 现算（与 buildConfig 的官方模式同一口径）
  const weightOf = {};
  for (const b of Object.values(version.bosses)) if (b && b.bossId && Number.isFinite(Number(b.weight))) weightOf[b.bossId] = Number(b.weight);
  const weights = (hidden) => Object.fromEntries(
    Object.values(rounds).filter((x) => x.isBoss && (hidden ? x.isHidden : !x.isHidden))
      .flatMap((x) => Object.keys(x.bossTemplates || {})).map((b) => [b, weightOf[b]]),
  );
  // 玩法字段：research 模式对象里除骨架键之外的全部
  const out = {};
  for (const [k, v] of Object.entries(researchMode)) if (!SKELETON_KEYS.includes(k)) out[k] = v;
  out.rounds = rounds;
  out.spRounds = Object.keys(rounds).map(Number).filter((r) => rounds[r].isSpPrepare === true);
  out.lastRound = lastRound;
  out.bossRound = bossRound;
  out.hiddenRound = hiddenRound;
  out.combatTimeLimit = Object.fromEntries(Object.entries(rounds).map(([r, x]) => [r, x.combatTimeLimit]));
  out.stages = Array.isArray(sk.stages) ? sk.stages.slice() : [];
  // 盟约：本版本官方绝境的 active 列表（过滤掉本版本 bonds 里没有的）+ 玩法自己的盟约（zjOnly / annOnly：已在 bonds 里的
  // 认出来，还没并入的由 extraBonds 点名 —— 派生发生在 applyZhajingContent / applyAnnihilationMods 之前）
  const bonds = version.bonds || {};
  const ownKind = kind === 'zhajing' ? (b) => b.zjOnly === true : (b) => b.annOnly === true;
  const official = (sk.activeBondIds || []).filter((id) => bonds[id]);
  const inBonds = Object.keys(bonds).filter((id) => bonds[id] && ownKind(bonds[id]));
  const pending = (extraBonds || []).filter((id) => !inBonds.includes(id));
  out.activeBondIds = [...official, ...inBonds, ...pending];
  out.inactiveBondIds = (researchMode.inactiveBondIds || []).filter((id) => bonds[id]);
  out.bossWeights = weights(false);
  out.hiddenBossWeights = weights(true);
  out.bossHpScale = researchMode.bossHpScale && typeof researchMode.bossHpScale === 'object' ? researchMode.bossHpScale : sk.bossHpScale;
  // 商店 / 升级 / 颜色：research 自带（与官方同一套数值），没有就抄骨架
  for (const k of ['upgradePrices', 'maxShopLevel', 'shopSlots', 'levelTagColors', 'specialPhaseTime', 'inactiveEnemyKeys']) {
    if (out[k] == null && sk[k] != null) out[k] = sk[k];
  }
  // 湮灭：enemyScale 是 20 回合的表；炸惊是 15 回合的 —— research 带着就原样用
  if (!out.enemyScale) report.notes.push(`${kind}: research carries no enemyScale, the skeleton's is used`);
  report.notes.push(`${kind} ${solo ? 'single' : 'multi'}: derived from ${skeletonId}`);
  return { mode: out, report };
}

/**
 * 按「本版本有没有这个 charId」过滤 research 的棋子记录。
 *  - `chess_zj_*` / `chess_char_9_*`（玩法原创 id）不按 charId 过滤 —— 它们是玩法包自己的棋，id 不与官方冲突；
 *  - 其余（盟约干员的玩法副本，如 chess_chen3_a）：本版本有同 charId 的官方棋才并入，否则丢弃并逐条记录（Lead 2026-12-06 批）。
 * @param {Record<string, any>} chess research 的棋子记录
 * @param {{ charIds: Set<string>, ids: Set<string> }} have 本版本的 charId / 棋 id 集合
 * @param {(id: string, why: string) => void} dropped
 * @returns {Record<string, any>} 留下的记录（浅拷贝）
 */
export function filterPlaySetChess(chess, have, dropped) {
  const out = {};
  for (const [id, rec] of Object.entries(chess || {})) {
    if (/^chess_zj_/.test(id) || /^chess_char_9_/.test(id)) { out[id] = rec; continue; }
    if (have.ids.has(id) || have.charIds.has(rec && rec.charId)) { out[id] = rec; continue; }
    dropped(id, `no chess of charId ${rec && rec.charId} in this version`);
  }
  return out;
}

/**
 * 盟约覆盖块（zj / ann）的目标 bondId 不在本版本 ⇒ 跳过并记录（默认版是 throw：那里 id 集合是已知的）。
 * @param {Record<string, any>} overrides
 * @param {Record<string, any>} bonds 本版本 bonds
 * @param {(id: string, why: string) => void} dropped
 */
export function filterBondOverrides(overrides, bonds, dropped) {
  const out = {};
  for (const [id, v] of Object.entries(overrides || {})) {
    if (!bonds[id]) { dropped(id, 'no such bond in this version'); continue; }
    out[id] = v;
  }
  return out;
}

/**
 * 湮灭两条新盟约的 members：research 按盟约名册写，这里按**本版本实际并入的棋**重算（含 chessAnnBonds 的那批）。
 * @param {any} bond research 的 annOnly 盟约记录
 * @param {Record<string, any>} chess 并入后的本版本棋表（base 形态 id → 记录）
 * @returns {any} 新记录（members / visibleMembers 重算）
 */
export function rebindBondMembers(bond, chess) {
  const members = (bond.members || []).filter((id) => chess[id]);
  const visible = (bond.visibleMembers || []).filter((id) => chess[id]);
  return { ...bond, members, visibleMembers: visible };
}

/**
 * 整体：把 research 的玩法内容按本版本过滤，给 build-data 的 merge 函数用。
 * @param {any} content docs/research/18（炸惊）
 * @param {any} mods docs/research/20（湮灭 mod）
 * @param {{ chess: Record<string, any>, bonds: Record<string, any>, garrisons: Record<string, any> }} files 已构建的官方产物
 * @param {{ warn: (msg: string) => void, defaultGarrisons?: Record<string, any>, backupUnits?: Record<string, any>, tokenIds?: Set<string> }} io
 *   defaultGarrisons：默认版（盟约四期）data/garrisons.json 的记录 —— mod 整条带来的干员引用的**官方**特质在那里
 *   （红豆的「购买价格为 1」），本版本没有这名干员，特质随干员一起带进来。
 *   backupUnits：本版本 backups.json `units`（替身单位，按职业）——mod 记录的替身不在本版本时按同职业重绑。
 *   tokenIds：本版本 tokens.json 的 token id —— 炸惊召唤物与之重名的不并入（不遮官方记录）。
 */
export function adaptPlaySetContent(content, mods, files, { warn = () => {}, defaultGarrisons = null, backupUnits = null, tokenIds = null } = {}) {
  const charIds = new Set(Object.values(files.chess).map((c) => c && c.charId).filter(Boolean));
  const ids = new Set(Object.keys(files.chess));
  const have = { charIds, ids };
  const dropped = [];
  const note = (id, why) => { dropped.push(`${id}: ${why}`); warn(`play set: dropped ${id} (${why})`); };
  // 本版本存在的盟约 = 官方 bonds + 炸惊自己的 zjOnly 盟约（即将并入）
  const bondsHere = new Set([...Object.keys(files.bonds), ...Object.keys(content?.bonds || {}).filter((id) => content.bonds[id]?.zjOnly === true)]);
  const filterChessBonds = (chess, label) => Object.fromEntries(Object.entries(chess).map(([id, rec]) => {
    if (!Array.isArray(rec.bonds)) return [id, rec];
    const keep = rec.bonds.filter((b) => bondsHere.has(b));
    if (keep.length === rec.bonds.length) return [id, rec];
    note(`${label} ${id}`, `bond(s) ${rec.bonds.filter((b) => !bondsHere.has(b)).join(', ')} not in this version (dropped from the record)`);
    return [id, { ...rec, bonds: keep }];
  }));
  const zjChess = filterChessBonds(filterPlaySetChess(content?.chess || {}, have, note), 'zhajing chess');
  const annChessRaw = filterPlaySetChess(mods?.chess || {}, have, note);
  // 配对：丢弃的 base / golden 要成对 —— 一边在一边不在就两边都丢
  const pairOk = (rec) => {
    const g = rec.goldenId ? (rec.isGolden ? annChessRaw[rec.baseId] : annChessRaw[rec.goldenId]) : null;
    return !rec.goldenId || !!g;
  };
  const annChess = Object.fromEntries(Object.entries(annChessRaw).filter(([, rec]) => pairOk(rec)));
  for (const [id, rec] of Object.entries(annChessRaw)) if (!annChess[id]) note(id, 'its base/golden pair was dropped');
  // 替身（backup.charId）：mod 记录按盟约写（预备干员-医疗 char_605_cmedic），规程的替身表是另一套（Touch char_613_acmedc）。
  // 本版本 backups 里没有的，按**同职业**重绑到本版本的替身单位 [ASSUMED：两季的「预备干员-<职业>」是同一角色]。
  const units = backupUnits && typeof backupUnits === 'object' ? backupUnits : null;
  if (units) {
    const byProf = {};
    for (const [charId, u] of Object.entries(units)) if (u && u.profession && Array.isArray(u.standsIn)) (byProf[u.profession] ||= []).push(charId);
    for (const [id, rec] of Object.entries(annChess)) {
      const b = rec.backup;
      // PRESET 记录的替身就是它自己（红豆 char_290_vigna）—— 那是「用自己的身体」，不需要本版本的替身表，不动
      if (!b || !b.charId || units[b.charId] || b.charId === rec.charId) continue;
      const prof = rec.profession || mods?.chess?.[id]?.profession;
      const to = (byProf[prof] || []).filter((c) => /^char_6\d\d_/.test(c) && !/^char_60[0-7]_c/.test(c))[0] || (byProf[prof] || [])[0];
      if (to) { annChess[id] = { ...rec, backup: { ...b, charId: to } }; note(id, `stand-in ${b.charId} is not in this version's backups, rebound to ${to}`); }
      else note(id, `stand-in ${b.charId} is not in this version's backups and no ${prof} stand-in exists here`);
    }
  }
  // 炸惊召唤物（backups.tokens）：本版本 tokens.json 已有官方记录的，**不并入**（它会把官方的完整记录遮住 —— 与默认版同一条
  // 纪律，tools/build-data.mjs applyZhajingContent 的注释）；只带本版本两边都没有的那些。
  const backupTokens = {};
  for (const [tokenId, rec] of Object.entries(content?.backupTokens || {})) {
    if (tokenIds && tokenIds.has(tokenId)) { note(`backupToken ${tokenId}`, 'this version already has an official tokens.json record (not merged)'); continue; }
    backupTokens[tokenId] = rec;
  }
  // 湮灭 mod 干员引用的 garrison：被留下的棋引用的那些，以及它们 owners 指向的棋被留下的那些。
  const usedG = new Set();
  for (const rec of Object.values(annChess)) for (const g of rec.garrisonIds || []) usedG.add(g);
  const annGarrisons = Object.fromEntries(Object.entries(mods?.garrisons || {}).filter(([id, rec]) => usedG.has(id) || (rec.owners || []).some((o) => annChess[o])));
  const annGarrisonsTrimmed = {};
  for (const [id, rec] of Object.entries(annGarrisons)) annGarrisonsTrimmed[id] = { ...rec, owners: (rec.owners || []).filter((o) => annChess[o]) };
  // 整条带来的干员（如红豆 chess_char_9_01_*）引用的特质是**官方**记录（默认版 garrison_04_a/b「购买价格为 1」，owner
  // chess_char_1_05 = 盟约的红豆）：本版本的池没有这个干员，也就没有这条特质。mod 把整条干员带进来，它的特质记录也
  // 要跟着进来 —— 与 mod 自带的 garrison_c_* 同一范式。只补「被留下的棋引用、且本版本确实没有」的那些，owners 改写成
  // 引用它的 mod 棋；补进来的记录若引用本版本不存在的 effect / pool，applyAnnihilationMods 的既有校验会拦下。
  const carriedGarrisons = {};
  const carry = (garrisonId, ownerIds) => {
    if (files.garrisons[garrisonId] || annGarrisonsTrimmed[garrisonId] || carriedGarrisons[garrisonId]) return;
    const rec = mods?.garrisons?.[garrisonId];
    if (rec) { carriedGarrisons[garrisonId] = { ...rec, owners: ownerIds }; return; }
    const official = defaultGarrisons?.[garrisonId];
    if (official) carriedGarrisons[garrisonId] = { ...official, owners: ownerIds };
    else warn(`play set: garrison ${garrisonId} is referenced by a kept chess but neither this version nor the package has it`);
  };
  const refOwners = {};
  for (const [id, rec] of Object.entries(annChess)) for (const g of rec.garrisonIds || []) (refOwners[g] ||= []).push(id);
  for (const [g, owners] of Object.entries(refOwners)) if (!files.garrisons[g]) carry(g, owners);
  Object.assign(annGarrisonsTrimmed, carriedGarrisons);
  const zjBonds = filterBondOverrides(content?.bondZjOverrides || {}, files.bonds, note);
  const annBonds = filterBondOverrides(mods?.bondAnnOverrides || {}, files.bonds, note);
  const annBondEdges = Object.fromEntries(Object.entries(mods?.chessAnnBonds || {}).filter(([id]) => files.chess[id]));
  for (const id of Object.keys(mods?.chessAnnBonds || {})) if (!files.chess[id]) note(`annBonds ${id}`, 'no such chess in this version');
  return {
    zhajing: { ...content, chess: zjChess, bondZjOverrides: zjBonds, backupTokens },
    annihilation: { ...mods, chess: annChess, garrisons: annGarrisonsTrimmed, bondAnnOverrides: annBonds, chessAnnBonds: annBondEdges },
    dropped,
    counts: {
      zjChess: Object.keys(zjChess).length, annChess: Object.keys(annChess).length, annGarrisons: Object.keys(annGarrisonsTrimmed).length,
      zjBondOverrides: Object.keys(zjBonds).length, annBondOverrides: Object.keys(annBonds).length, annBondEdges: Object.keys(annBondEdges).length,
      zjBackupTokens: Object.keys(backupTokens).length,
    },
  };
}

/**
 * 构建期护栏（act3 下）：玩法模式的每一处引用都要在本版本里闭合。命中即 integrity error。
 * @param {Record<string, any>} modes config.modes
 * @param {{ waves: Record<string, any>, stages: Record<string, any>, bosses: Record<string, any>, bonds: Record<string, any> }} files
 * @returns {string[]}
 */
export function checkPlaySetModes(modes, files) {
  const errors = [];
  const wave = (id) => files.waves[id], stage = (id) => files.stages[id], bond = (id) => files.bonds[id], boss = (id) => files.bosses[id];
  for (const [modeId, m] of Object.entries(modes)) {
    if (m.difficulty !== 'ANNIHILATION' && m.difficulty !== 'ZHAJING') continue;
    for (const [r, row] of Object.entries(m.rounds || {})) {
      if (row.template && !wave(row.template)) errors.push(`${modeId} r${r}: template ${row.template} is not a wave of this version`);
      for (const [b, t] of Object.entries(row.bossTemplates || {})) {
        if (!boss(b)) errors.push(`${modeId} r${r}: leader ${b} is not a boss of this version`);
        if (!wave(t)) errors.push(`${modeId} r${r}: leader template ${t} is not a wave of this version`);
      }
    }
    for (const s of m.stages || []) if (!stage(s)) errors.push(`${modeId}: stage ${s} is not a stage of this version`);
    for (const b of m.activeBondIds || []) if (!bond(b)) errors.push(`${modeId}: active bond ${b} is not a bond of this version`);
    for (const b of m.inactiveBondIds || []) if (!bond(b)) errors.push(`${modeId}: inactive bond ${b} is not a bond of this version`);
    for (const b of Object.keys(m.bossWeights || {})) if (!boss(b)) errors.push(`${modeId}: bossWeights names ${b}, not a boss of this version`);
    for (const b of Object.keys(m.hiddenBossWeights || {})) if (!boss(b)) errors.push(`${modeId}: hiddenBossWeights names ${b}, not a boss of this version`);
  }
  return errors;
}
