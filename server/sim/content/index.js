// server/sim/content/index.js — installs all content into a Battle (DESIGN §7).
//
// installContent(battle, { mode }) — applies the per-battle loadout data view (simdata withUnitLoadouts; DESIGN §16),
//   then mode 'full' (default): hand-authored kits (kits/index.js: one file per kit in kits/ops/) with generic
//   fallback + every domain module's install(battle); 'generic': generic kits only, no domain modules;
//   'none': no kits (units never cast skills) and no modules. Every module install runs inside try/catch:
//   a faulty content module is logged and skipped, never crashing the battle.
// setupUnitKit(battle, unit, mode) — resolves a unit's Kit: kits[baseChessId]?.(bb, chess, def) ?? generic.
//   Battle opts.kits ({ [baseChessId]: kitFn }) take precedence (tests / sandboxes).
//   On another official version's build (support isVersionData: config.version) an official kit is checked against the
//   operator it was written for (officialKitKey, kits/index.js KIT_CHAR_IDS): that version gives some chess ids to
//   other operators, whose kit is then found by charId (the tier kit of the record's tier, else a 自选 op-* kit), or
//   none (generic). The default data and the plugin content sets built on it keep the by-id lookup (DESIGN §35.22.3).
//   炸惊模拟 (ZHAJING) records are the one exception of the default data: a `chess_zj_*` record whose id is no kit key
//   takes the kit of its own charId (22 owned-6★ operators, e.g. chess_zj_12_a 凯尔希·思衡托 → ops/op-kalts2.js) and then,
//   last, the kit of the `chess_char_*` record of its character (def.kitSiblingId, simdata kitSiblingIdOf) — the pack's
//   0.3.1 kitOf tiers, without which the whole 炸惊 roster ran the generic kit (no talents, no skills, no targeting).
//   补位 stand-ins (isStandInDef: the def of simdata getStandIn — the chess's ids, another character's body): the kit is
//   kits[def.charId] (the stand-in's own, kits/ops/standin-<codename>.js), never the chess id's — that is the replaced
//   operator's kit; without one, the generic kit plus the talents it can apply exactly (generic.js genericTalents).
//   A stand-in has no default skill: its kit authors every skill it supports in `skills` (selectSkillSpec).
//   自选 pieces (isDiyDef: the def of simdata getDiy — a DIY slot's ids, the picked operator's body) take their kit the
//   same way: kits[def.charId] (an owned 6★'s kits/ops/op-<codename>.js, a prototype's standin-<codename>.js), else the
//   generic kit plus genericTalents; no default skill either (the pick chooses any of the three).
//   Operator loadouts (DESIGN §16): the def is resolved for the unit's selected skill / module (simdata getChess), so
//   the kit receives `chess.skill` = the SELECTED skill record and `bb` = its blackboard (talents / trait / module of
//   the selected module). Kit contract (backward compatible): `{ skill?, skills?: { [skillId]: SkillSpec }, talents,
//   trait, install? }` — the skill spec is `skills[selectedSkillId]` when the kit authors it, else `skill` only when
//   the selected skill is the chess's default one, else the GENERIC spec of the selected skill (its generic install,
//   e.g. counter damage, is chained after the kit's). Talents / trait / install of the kit always apply.
//   syncUnitLoadout (called first, before the battle starts): a unit whose def lacks the loadout of its own input entry
//   (id-only data lookups in a multi-player field; an entry without loadout fields = the default) is given its own
//   def; summon pieces follow their owner (an inline `def` of a token entry is kept). Summons spawned AFTER the start
//   are resolved by Battle (getToken(id, owner.defId, owner.def.loadout)), not here.
// registerAllMeta(registry) — calls each domain module's registerMeta(registry) (prep side, server boot).

import { genericKit, genericTalents } from './generic.js';
import { EXTENSIONS, installExtensions } from './extensions.js';
import { compileDsl } from './dsl/compile.js';
import { validateSkillSpec, matchesSchema, MODS_SCHEMA } from '../../../shared/plugins/skillSpec.js';
import { withUnitLoadouts } from '../simdata.js';
import { isDuelMode } from '../../../shared/duel-constants.js';
import { isPotential } from '../../../shared/potential.js';
import { RECORD_MAPS } from '../../../shared/plugins/dataUtils.js';
import { ANN_KITS } from './kits/annihilation.js';
import { isAnnihilationBattle, isVersionData } from './support/index.js';

// Content files are loaded with guarded dynamic imports: a module that fails to load (syntax error, throwing
// top-level code, missing file) is logged and replaced by an empty module instead of breaking the server.
async function safeImport(path) {
  try {
    return await import(path);
  } catch (e) {
    console.error(`[content] failed to load ${path}: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`);
    return {};
  }
}

const KIT_REGISTRY = await safeImport('./kits/index.js');
// 炸惊模拟 (拓展玩法模式 ZHAJING): `jibian` / `ejibian` install the 惊变 content domains, `jibianBonds` is the pure
// helper module (惊变羁绊: activeBonds / ownedJibianIdsOf / bondHintsFor — no install of its own), and `forge` is the
// 锻造器's battle side (shared/forgeData.js decides the numbers, this domain applies range / block / sp-cost and the
// crit / lifesteal hooks — 惊变「黑闪」 sums its crit through the same hook). Missing a name here is a SILENT failure:
// the domain's handlers never install and nothing throws (handoff/ZHAJING-SPLIT-PLAN §5.6). The files are the
// engine-cards worker's; a file that is absent loads as {} through safeImport like any other.
// `bonds/addon/annbonds` 是湮灭模拟两条专属盟约（罗德岛 / 卡兹戴尔）的战斗侧 + 整备侧（断角里程碑）。它放在
// bonds/addon/ 里与 zjbonds 同类，所以这里的名字带路径（safeImport 拼成 './bonds/addon/annbonds.js'）；排在最后装，
// 保证晚于 `bonds`（含 bonds/core 的官方钩子）。少一行 = 两条盟约的 20 个 bb 键全哑且不报错。
// `overlimitRelics` 是超限模拟「词条」（饰品）的战斗侧 + 整备侧（server/sim/content/overlimitRelics.js）：只在
// `flags.overlimit` 且 `battleInput.relicsOverlimit` 非空时才挂监听器，普通 / 湮灭 / 炸惊一帧不变。
// `overlimitNegative` 是同一模式的「负面词条」（server/sim/content/overlimitNegative.js，业主 2026-10-31 第二批）：
// 另一张表、另一个键（`battleInput.relicsOverlimitNegative`），同样只在 `flags.overlimit` 且选了负面词条时才挂监听器。
const DOMAIN_NAMES = ['tokens', 'devices', 'enemies', 'bosses', 'bonds', 'garrisons', 'items', 'bands', 'choices', 'hazard', 'relics', 'overlimitRelics', 'overlimitNegative', 'jibian', 'ejibian', 'jibianBonds', 'forge', 'bonds/addon/annbonds', 'duelx'];
const DOMAINS = await Promise.all(DOMAIN_NAMES.map((n) => safeImport(`./${n}.js`)));
const tokens = DOMAINS[0];

/**
 * 惊变羁绊 helper module (server/sim/content/jibianBonds.js), guarded: `{}` while the file is absent, so every caller
 * has to go through the wrappers below and nothing throws at load time.
 */
const JIBIAN_BONDS_MOD = DOMAINS[DOMAIN_NAMES.indexOf('jibianBonds')] ?? {};

/**
 * 惊变羁绊 queries for the match side (no sim import in the match: this module is reachable through content/index.js,
 * which the match already loads for registerAllMeta). Every call is total: without the content file the answers are
 * "no 羁绊 active" / "no hint", which is exactly what a mode without 惊变 needs.
 */
export const jibianBonds = Object.freeze({
  /** The 惊变羁绊 the owned card ids complete: `[{ def, count, threshold }]`. */
  activeBonds: (ids) => (typeof JIBIAN_BONDS_MOD.activeBonds === 'function' ? JIBIAN_BONDS_MOD.activeBonds(ids) : []),
  /** Raw owned card ids of a player's effect refs (`key` = `jibian:<effectId>`). */
  ownedJibianIdsOf: (ps) => (typeof JIBIAN_BONDS_MOD.ownedJibianIdsOf === 'function' ? JIBIAN_BONDS_MOD.ownedJibianIdsOf(ps) : []),
  /** The 「羁绊名 已有/阈值」 line of one card (null when that card belongs to no 羁绊). */
  bondHintsFor: (cardId, owned) => (typeof JIBIAN_BONDS_MOD.bondHintsFor === 'function' ? JIBIAN_BONDS_MOD.bondHintsFor(cardId, owned) : null),
  /** Whether the content file loaded at all (tests / diagnostics). */
  loaded: typeof JIBIAN_BONDS_MOD.activeBonds === 'function',
});

/**
 * Merged kit registry: baseChessId → (bb, chess, def) => Kit, then the 补位 stand-in kits: stand-in charId → builder
 * (kits/index.js; each kit file is loaded guarded too)
 */
export const KITS = KIT_REGISTRY.KITS ?? Object.freeze({});

/** Domain modules in install order: tokens, devices, enemies, bosses, bonds, garrisons, items, bands, choices, hazard, relics, overlimitRelics, jibian, ejibian, jibianBonds, forge, bonds/addon/annbonds. */
export const MODULES = Object.freeze(DOMAIN_NAMES.map((n, i) => [n, DOMAINS[i]]));

/**
 * Whether `def` is a 补位 stand-in: a chess fielded with another character's body (simdata getStandIn — `standInFor` =
 * the replaced operator's charId, `charId` = the stand-in's, which differ).
 */
export function isStandInDef(def) {
  return !!(def && def.standInFor && def.charId && def.charId !== def.standInFor);
}

/**
 * Whether `def` is a 自选 piece: a DIY slot fielded with a picked operator's body (simdata getDiy — `diyFor` = the slot's
 * base id, `charId` = the operator's).
 */
export function isDiyDef(def) {
  return !!(def && def.diyFor && def.charId);
}

/** A def whose body is another character than its chess id names (补位 stand-in, 自选 piece): its kit is keyed by charId. */
const isOtherBody = (def) => isStandInDef(def) || isDiyDef(def);

/** Tier kit key → the charId it was written for (kits/index.js). */
const KIT_CHAR_IDS = KIT_REGISTRY.KIT_CHAR_IDS ?? Object.freeze({});

/** A 炸惊模拟 chess record (`chess_zj_*`, data/chess.json: `zhajing`, `visible: false`, the mode's own roster). */
const isZhajingChessDef = (def) => /^chess_zj_/.test(String(def?.baseId ?? def?.id ?? '')) || /^chess_zj_/.test(String(def?.id ?? ''));
/** charId → its tier kit keys, in KIT_FILES order (kits/index.js). */
const TIER_KIT_KEYS_BY_CHAR = KIT_REGISTRY.TIER_KIT_KEYS_BY_CHAR ?? Object.freeze({});
const tierOfKitKey = (key) => Number(/^chess_char_(\d+)_/.exec(key)?.[1]);
/** A plugin's chess record (shared/plugins/dataUtils.js RECORD_MAPS: chess_x_ ids). */
const isPluginChess = (id) => String(id ?? '').startsWith(`${RECORD_MAPS.chess[0]}_`);

/**
 * The official kit of operator `charId`: its tier kit of `tier`, else its first tier kit, else a kit registered under
 * the charId itself (a 自选 op-* or stand-in kit), else null.
 */
function kitKeyForChar(charId, tier, kits = KITS, tierKeys = TIER_KIT_KEYS_BY_CHAR) {
  const keys = tierKeys[charId];
  if (keys?.length) return keys.find((k) => tierOfKitKey(k) === tier) ?? keys[0];
  return Object.hasOwn(kits, charId) ? charId : null;
}

/**
 * 炸惊模拟 (拓展玩法模式 ZHAJING), first tier after the by-id lookup of the pack's 0.3.1 `kitOf`: the kit registered under
 * the record's own charId. 炸惊 fields 22 owned-6★ operators as plain `chess_zj_*` records (`isDiy` false, `diyFor` unset,
 * a charId of a real operator), whose body IS that operator — so their `kits/ops/op-<codename>.js` (registered under the
 * charId by OPERATOR_KIT_FILES) is the kit they must run. Without this tier they silently ran the generic kit: no
 * talents, no hand-authored skills and none of the operator's own targeting (owner report 2026-11-01 「天猫索敌逻辑不对」:
 * 凯尔希·思衡托 `chess_zj_12_a` / `chess_zj_12_b`, char_1052_kalts2, ran the generic kit instead of `ops/op-kalts2.js`).
 *
 * Only a `chess_zj_*` def takes this tier: every other record keeps the resolution it had (the 0.3.1 pack has no
 * `chess_char_9_*` 盟约·干员 records, which this repository does have and which are content of other modes).
 */
function zhajingKitKey(def, kits = KITS) {
  if (!isZhajingChessDef(def)) return null;
  // Only the 自选 operator kits (OPERATOR_KITS) are this tier. Since 0.4.x the 第一期 charId kits (`ops/ver-*.js`,
  // VERSION_KITS) are merged into KITS under their charId too, so a bare `Object.hasOwn(kits, charId)` would claim
  // every operator and shadow the 别名档 below — a 炸惊 record generated from a `chess_char_*` record must run THAT
  // record's hand-authored kit, not another version's re-authoring of the same operator.
  const operatorKits = KIT_REGISTRY.OPERATOR_KITS ?? Object.freeze({});
  if (!def.charId || !Object.hasOwn(operatorKits, def.charId)) return null;
  return Object.hasOwn(kits, def.charId) && kits[def.charId] ? def.charId : null;
}

/**
 * 炸惊模拟, 别名档 (last, as in the pack): the kit of the `chess_char_*` record of the same character — `def.kitSiblingId`
 * (simdata DataSource.kitSiblingIdOf: `chess_zj_01_a` 能天使 → `chess_char_3_01`). 炸惊's other ~111 operators are plain
 * `chess_zj_*` records whose id is no kit key and whose charId has no `ops/op-*.js`; their hand-authored kit hangs on the
 * `chess_char_<tier>_<n>` record the 炸惊 record was generated from. Tried last, so every tier above keeps its meaning.
 */
function zhajingAliasKitKey(def, kits = KITS) {
  if (!isZhajingChessDef(def)) return null;
  const alias = def.kitSiblingId;
  if (typeof alias !== 'string' || !alias) return null;
  // the sibling's `_a` record is the registered key (`chess_char_3_01_a`); a few kit files also register their `_b`
  return [alias, `${alias}_a`, `${alias}_b`].find((k) => Object.hasOwn(kits, k) && kits[k]) ?? null;
}

/**
 * The key of `def`'s kit in KITS, or null (generic). A stand-in's and a 自选 piece's: its charId (isOtherBody), on every
 * data (a version's 自选 pick borrows its tier kit under the charId: kits/index.js DIY_BORROW_CHARS). Any
 * other def: the kit of its id (baseId, the exact id, or the suffix-less id), and — **only inside a 炸惊模拟 battle**
 * (`opts.zhajing`, the battle's `zj` view; the pack's 0.3.1 kitOf tiers) — for a `chess_zj_*` record its own charId
 * (zhajingKitKey) and then the `chess_char_*` sibling of its character (zhajingAliasKitKey, def.kitSiblingId).
 * The mode gate is deliberate: a `chess_zj_*` record is 炸惊 content and only that mode fields it, while the official
 * modes' content audits (test/sim) do field those records synthetically — there they must keep the by-id lookup and with
 * it the generic kit they had before this tier existed, or the audits stop describing the official set.
 * On another version's build (`data` carries config.version; default: the loaded data) that kit counts only when it was
 * written for the def's charId (KIT_CHAR_IDS), else the kit is found by its charId (kitKeyForChar); a chess whose own kit
 * was written for its operator but failed to load stays generic, as on the default data. Only an official record with a
 * real charId takes that path: test fixtures (charId defaults to the chess id) and plugin chess (chess_x_ ids;
 * forgeImport leaves `kitRef` out on purpose to keep the generic kit) keep the by-id lookup. The default data and the
 * plugin content sets built on it keep the by-id lookup of before versions M0 (test/versions-keying.test.js).
 * `registries` replaces the official registries (KITS, KIT_CHAR_IDS, TIER_KIT_KEYS_BY_CHAR) for tests only, e.g. to
 * model a kit file that failed to load.
 */
export function officialKitKey(def, data, { kits = KITS, kitCharIds = KIT_CHAR_IDS, tierKeys = TIER_KIT_KEYS_BY_CHAR, zhajing = false } = {}) {
  if (!def) return null;
  if (isOtherBody(def)) return Object.hasOwn(kits, def.charId) ? def.charId : null;
  const bare = String(def.baseId ?? def.id ?? '').replace(/_[ab]$/, '');
  const byId = [def.baseId, def.id, bare].find((k) => k != null && Object.hasOwn(kits, k) && kits[k]) ?? null;
  const zjKey = () => (zhajing ? zhajingKitKey(def, kits) ?? zhajingAliasKitKey(def, kits) : null);
  if (!isVersionData(data)) return byId ?? zjKey();
  const real = typeof def.charId === 'string' && def.charId.startsWith('char_') && !def.charId.startsWith('char_x_') ? def.charId : null;
  if (!real || isPluginChess(def.baseId ?? def.id)) return byId;
  if (byId && (kitCharIds[byId] ?? real) === real) return byId;
  if (!byId && kitCharIds[`${bare}_a`] === real) return null;
  return kitKeyForChar(real, def.tier, kits, tierKeys) ?? (zhajing ? zhajingAliasKitKey(def, kits) : null);
}

/**
 * The kit builder of an operator def in `reg` ({ [key]: (bb, chess, def) => Kit }), or undefined. A stand-in's and a
 * 自选 piece's kit is keyed by its charId (`char_609_acguad`, `char_112_siege`) and by nothing else: the chess id it keeps
 * names the replaced operator's kit (a DIY slot has none). Any other def: baseId (`…_a`, data/SIM.md), the exact id, or
 * the suffix-less id of DESIGN §5.6's example. The official registry (KITS) goes through officialKitKey, which also
 * checks the operator; EXTENSIONS and injected Battle opts.kits keep the plain lookup.
 */
function registeredKit(def, reg, opts = null) {
  if (!def || !reg) return undefined;
  if (reg === KITS) {
    const key = officialKitKey(def, undefined, opts ?? undefined);
    return key == null ? undefined : KITS[key];
  }
  if (isOtherBody(def)) return Object.prototype.hasOwnProperty.call(reg, def.charId) ? reg[def.charId] : undefined;
  const bare = String(def.baseId ?? def.id ?? '').replace(/_[ab]$/, '');
  return [def.baseId, def.id, bare].map(k => Object.hasOwn(reg, k) ? reg[k] : undefined).find(Boolean);
}

/** Official kit key or file stem; no path supplied by a plugin is ever imported. */
export function officialKit(ref) {
  if (Object.hasOwn(KITS, ref)) return KITS[ref];
  const file = Object.values(KIT_REGISTRY.KIT_FILES || {}).flat().concat(
    KIT_REGISTRY.STANDIN_KIT_FILES || [], KIT_REGISTRY.OPERATOR_KIT_FILES || [],
    KIT_REGISTRY.VERSION_KIT_FILES || [], KIT_REGISTRY.DIY_BORROW_KIT_FILES || [],
  ).find(f => f.replace(/\.js$/, '') === ref);
  if (!file) return undefined;
  const stem = file.replace(/\.js$/, '');
  if (stem.startsWith('chess_')) return KITS[stem.split('-')[0] + '_a'];
  const code = stem.replace(/^(op|standin|ver)-/, '');
  return Object.entries(KITS).find(([k]) => k.startsWith('char_') && k.endsWith('_' + code))?.[1];
}

/**
 * [ASSUMED] A one-skill DIY or stand-in uses that kit's default skill (DESIGN §32.5). Multi-skill clones keep
 * explicit `skills[id]` so selectSkillSpec does not treat the default spec as every selected skill.
 */
function bindDefaultSkill(k, chess, d) {
  if (k?.skill && isOtherBody(d) && chess?.skills?.length === 1 && d?.skill?.id && !k.skills?.[d.skill.id]) {
    return { ...k, skills: { ...(k.skills || {}), [d.skill.id]: k.skill } };
  }
  return k;
}

/**
 * C2 order: extension → DSL → JSON SkillSpec → kitRef → official → generic.
 * `opts.zhajing` (a 炸惊模拟 battle: `setupUnitKit` passes `!!battle.zj`) enables the pack's 炸惊 kit tiers for
 * `chess_zj_*` records — see officialKitKey. Omitted everywhere else, so every other caller keeps the by-id lookup.
 */
export function kitOf(def, reg = KITS, opts = null) {
  if (!def) return undefined;
  // Explicit Battle opts.kits retain their existing precedence and lookup-only semantics.
  if (reg !== KITS) return registeredKit(def, reg);
  const ext = registeredKit(def, EXTENSIONS) ?? (def.charId?.startsWith('char_x_') ? EXTENSIONS[def.charId] : undefined);
  if (ext) return ext;
  const raw = def.raw || {};
  if (raw.dsl != null) return (bb, chess, d) => bindDefaultSkill(compileDsl(raw.dsl, { bb, chess, def: d }), chess, d);
  if (raw.skillSpec != null) return (bb, chess, d) => {
    const spec = chess.skill?.skillSpec ?? raw.skillSpec;
    const errors = validateSkillSpec(spec);
    const mods = chess.talentMods ?? {};
    if (errors.length || !matchesSchema(mods, MODS_SCHEMA)) throw Object.assign(new Error('Invalid JSON SkillSpec'), { code: 'PLUGIN_SKILL_SPEC' });
    return { skills: { [d.skill?.id]: spec }, talents: Object.keys(mods).length ? [{ install(b, u) {
      b.addBuff(u, { key: 'talent:plugin', mods, persist: true, allowDead: true });
    } }] : [] };
  };
  if (raw.kitRef != null) {
    const f = officialKit(raw.kitRef);
    if (!f) return undefined;
    return (bb, chess, d) => {
      return bindDefaultSkill(f(bb, chess, d), chess, d);
    };
  }
  const own = registeredKit(def, KITS, opts);
  // 湮灭棋保留自己的技能、天赋与模组数值。只借用同一 charId 的行为。
  if (own || !opts?.annihilation || raw.annihilation !== true || !/^chess_char_9_/.test(def.baseId ?? def.id)) return own;
  if (Object.hasOwn(ANN_KITS, def.charId)) return ANN_KITS[def.charId];
  const key = kitKeyForChar(def.charId, def.tier);
  return key == null ? undefined : KITS[key];
}

/** The generic kit of an operator def; a stand-in's / 自选 piece's also carries the talents generic.js can apply exactly. */
function fallbackKit(bb, raw, def) {
  const k = genericKit(bb, raw, def);
  if (!isOtherBody(def)) return k;
  const talents = genericTalents(def);
  return talents.length ? { ...k, talents: [...(k.talents ?? []), ...talents] } : k;
}

/** Resolve the Kit of an ally unit. Never throws (falls back to the generic kit). */
export function setupUnitKit(battle, unit, mode = 'full') {
  try { syncUnitLoadout(battle, unit); } catch (e) { battle._handlerError?.('loadout', unit, e); }
  if (mode === 'none') return {};
  const def = unit.def || {};
  const raw = def.raw ?? def;
  const bb = def.skill?.bb ?? {};
  if (unit.kind === 'token') {
    const tk = mode === 'full' ? (tokens.kits?.[def.id] ?? tokens.default?.[def.id]) : null;
    if (typeof tk === 'function') {
      try { const k = tk(bb, raw, def); if (k) return k; } catch (e) { battle._handlerError(`tokenKit:${def.id}`, unit, e); }
    }
    return def.skill ? genericKit(bb, raw, def) : {};
  }
  if (unit.kind !== 'op') return {};
  const injected = battle.opts && battle.opts.kits;
  // 炸惊模拟: the pack's kit tiers for `chess_zj_*` records apply inside that mode only (`battle.zj` is the mode's
  // bond view, null everywhere else) — see kitOf / officialKitKey.
  const kitOpts = battle.zj ? { zhajing: true } : isAnnihilationBattle(battle) ? { annihilation: true } : null;
  if (mode === 'full' || injected) {
    const f = kitOf(def, injected) ?? (mode === 'full' ? kitOf(def, KITS, kitOpts) : undefined);
    if (typeof f === 'function') {
      try {
        const k = f(bb, raw, def);
        if (k) return selectSkillSpec(k, bb, raw, def);
      } catch (e) {
        const dslCode = typeof e?.code === 'string' && /^PLUGIN_DSL_[A-Z0-9_]+$/.test(e.code);
        // A record that carries DSL, or a throw whose code is a DSL problem, is a corrupt content set.
        // Do not substitute the generic kit or an empty kit (DESIGN §32.7). Any other throw still falls back.
        // Matched as a pattern, not a quoted PLUGIN_* name: the error catalogue scans those strings.
        if (dslCode || raw.dsl != null) {
          if (e && typeof e === 'object') {
            e.contentFault = true;
            if (typeof e.code === 'string' && !String(e.message || '').includes(e.code)) e.message = `${e.code} ${e.message || ''}`.trim();
          }
          battle.contentFault = {
            layer: 'setupUnitKit',
            code: typeof e?.code === 'string' ? e.code : 'PLUGIN_DSL_SHAPE',
            message: String(e?.message || e),
          };
          throw e;
        }
        battle._handlerError(`kit:${isOtherBody(def) ? def.charId : def.baseId}`, unit, e);
      }
    }
  }
  return fallbackKit(bb, raw, def);
}

/** A unit's own PlayerBattleInput entry (operators: kind ≠ 'token'; tokens: kind 'token'), or null. */
function inputEntry(unit) {
  const list = unit && unit.player && unit.player.input && Array.isArray(unit.player.input.units) ? unit.player.input.units : null;
  if (!list || unit.uid == null) return null;
  const tok = unit.kind === 'token';
  return list.find((v) => v && v.uid === unit.uid && (v.kind === 'token') === tok) ?? null;
}

/**
 * The loadout `{ skillIndex, moduleId }` a unit's PlayerBattleInput entry gives; an entry without loadout fields means
 * the DEFAULT loadout (`{}`), never "whatever the data view maps this chess id to" (another player's choice in a
 * multi-player field). `standIn: true` rides along (补位: the stand-in def whatever the skill / module fields say), as
 * do `diy` (自选: the pick of a DIY slot's piece) and `potential` (0.2.2: 1–6, never a stand-in's). Null when the unit
 * has no input entry.
 */
function inputLoadout(unit) {
  const x = inputEntry(unit);
  if (!x) return null;
  const extra = {
    ...(x.standIn === true ? { standIn: true } : null),
    ...(x.diy && typeof x.diy === 'object' ? { diy: x.diy } : null),
    ...(x.standIn !== true && isPotential(x.potential) ? { potential: x.potential } : null),
  };
  if (x.skillIndex == null && x.moduleId == null) return extra;
  return { skillIndex: x.skillIndex ?? null, moduleId: x.moduleId ?? null, ...extra };
}

/** Put a def on a not-yet-deployed ally (the fields Battle._makeAlly takes from the def). */
function swapDef(unit, def) {
  const st = def.stats;
  unit.def = def;
  unit.defId = def.id;
  unit.name = def.name;
  unit.rangeGrid = def.rangeGrid;
  Object.assign(unit.base, {
    maxHp: st.maxHp, atk: st.atk, def: st.def, res: st.res, aspd: st.aspd, bat: st.bat, blockCnt: st.blockCnt,
    spRecovery: st.spRecovery, tauntLevel: st.tauntLevel, massLevel: st.massLevel, hpRecoveryPerSec: st.hpRecoveryPerSec,
    cost: st.cost, respawnTime: st.respawnTime,
  });
  unit.markDirty?.();
  unit.hp = unit.s ? unit.s.maxHp : st.maxHp;
}

/**
 * Loadout exactness (DESIGN §16) before the battle starts: an operator whose def does not carry the loadout of its own
 * PlayerBattleInput entry (the per-battle data view resolves id-only lookups per chess id — two players of one field
 * may give the same chess different loadouts) gets the def of its own loadout — an entry without loadout fields means
 * the default — and a summon piece follows its owner's (unless its entry carries an inline `def`). A no-op when the def
 * already matches (Battle passing the unit's loadout to getChess / getToken).
 */
export function syncUnitLoadout(battle, unit) {
  if (!battle || battle.started || !unit || unit.deployed || !unit.def || !battle.data) return;
  if (unit.kind === 'op') {
    const lo = inputLoadout(unit);
    if (!lo || typeof battle.data.getChess !== 'function') return;
    // an entry without loadout fields only needs a look when the def carries a non-default loadout
    if (!Object.keys(lo).length && !(unit.def.loadout && unit.def.loadout.isDefault === false)) return;
    const want = battle.data.getChess(unit.def.id, lo);
    if (want && want !== unit.def && want.id === unit.def.id) swapDef(unit, want);
  } else if (unit.kind === 'token' && unit.ownerUnit && unit.ownerUnit.kind === 'op' && typeof battle.data.getToken === 'function') {
    // an explicit inline def of the input entry (Battle `_tokenDef(id, owner, inp.def)`) is never replaced
    if (inputEntry(unit)?.def) return;
    const owner = unit.ownerUnit;
    syncUnitLoadout(battle, owner);
    if (!owner.def || !owner.def.loadout) return;
    const want = battle.data.getToken(unit.def.id, owner.def.id, owner.def.loadout);
    if (want && want !== unit.def && want.id === unit.def.id) swapDef(unit, want);
  }
}

/** Id of the selected skill of an operator def (null without a skill). */
const selectedSkillId = (def) => def?.skill?.id ?? def?.raw?.skill?.skillId ?? null;

/**
 * True when the def's selected skill is the chess's default skill (no loadout info ⇒ default). Never for a stand-in:
 * the skill it fields is the one its chess names (S2 on one chess, S3 on another), so its kit authors each in `skills`;
 * nor for a 自选 piece (the pick chooses any of its skills).
 */
const skillIsDefault = (def) => !isOtherBody(def) && (!def?.loadout || def.loadout.skillIsDefault !== false);

/**
 * The kit with the skill spec of the SELECTED skill (see header): `kit.skills[id]` → `kit.skill` (default skill only;
 * never for a stand-in) → the generic spec. Returns the kit itself when nothing changes; `kit.skillSource` tells which
 * one was used ('skills' | 'kit' | 'generic').
 * @param {object} kit hand-authored kit
 */
export function selectSkillSpec(kit, bb, raw, def) {
  const id = selectedSkillId(def);
  const map = kit && kit.skills && typeof kit.skills === 'object' ? kit.skills : null;
  if (id && map && Object.prototype.hasOwnProperty.call(map, id)) return { ...kit, skill: map[id] ?? null, skillSource: 'skills' };
  if (skillIsDefault(def)) return kit;
  const g = genericKit(bb, raw, def);
  const own = typeof kit.install === 'function' ? kit.install : null;
  const gen = typeof g.install === 'function' ? g.install : null;
  const out = { ...kit, skill: g.skill ?? null, skillSource: 'generic' };
  if (own && gen) out.install = (battle, unit) => { own(battle, unit); gen(battle, unit); };
  else if (gen) out.install = gen;
  return out;
}

/**
 * Whether the kit of `def` has a hand-authored spec for its selected skill (tools/kit-coverage.mjs, tests): `skills`
 * entry, or the kit's `skill` for the default skill when the kit is not the generic fallback. Never throws.
 * @returns {'skills'|'kit'|'generic'|'none'} where the spec comes from ('none' = no kit function at all)
 */
export function skillSpecSource(def, kits = KITS) {
  const f = kitOf(def, kits);
  if (typeof f !== 'function') return 'none';
  let k = null;
  try { k = f(def.skill?.bb ?? {}, def.raw ?? def, def); } catch { return 'generic'; }
  if (!k || k.generic) return 'generic';
  const id = selectedSkillId(def);
  if (id && k.skills && Object.prototype.hasOwnProperty.call(k.skills, id)) return 'skills';
  return skillIsDefault(def) && k.skill !== undefined ? 'kit' : 'generic';
}

/**
 * Install kits for every ally unit and (mode 'full') every domain module. First, a Battle constructed without the spec
 * path (server-run fields, bot rehearsals, tests) gets the same per-battle loadout data view createBattleFromSpec uses
 * (simdata withUnitLoadouts over its players' inputs), so summons spawned during the battle (`getToken(id, owner)`)
 * and every other id-only lookup resolve the owner's selected skill / module there too (DESIGN §16).
 */
export function installContent(battle, { mode = 'full', extra = null } = {}) {
  try {
    const view = withUnitLoadouts(battle.data, (battle.players || []).map((p) => p && p.input));
    if (view && view !== battle.data) battle.data = view;
  } catch (e) { battle._handlerError?.('loadoutView', null, e); }
  for (const u of battle.allyUnits) {
    if (u.kit) continue;
    try { battle._setupUnit(u); } catch (e) {
      if (e?.contentFault || battle.contentFault) {
        battle._handlerError('content:dsl', u, e);
        throw e;
      }
      battle._handlerError('setupUnit', u, e);
    }
  }
  if (mode === 'full') {
    installExtensions(battle);
    const duel = isDuelMode(battle.modeId);
    for (const [name, mod] of MODULES) {
      if (duel && (name === 'bonds' || name === 'bonds/addon/annbonds' || name === 'jibianBonds')) continue;
      if (typeof mod.install !== 'function') continue;
      try { mod.install(battle); } catch (e) { battle._handlerError(`content:${name}`, null, e); }
    }
  }
  for (const m of extra || []) {
    try { (typeof m === 'function' ? m : m.install)?.(battle); } catch (e) { battle._handlerError('content:extra', null, e); }
  }
}

/** Prep-side registration of every domain module (server boot). */
export function registerAllMeta(registry) {
  for (const [name, mod] of MODULES) {
    if (typeof mod.registerMeta !== 'function') continue;
    try { mod.registerMeta(registry); } catch (e) { console.error(`[content] ${name}.registerMeta failed:`, e); }
  }
}
