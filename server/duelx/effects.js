// server/duelx/effects.js — 决斗模拟's effect authoring source: the 五元组 (PLAN-OVERLAY §3.1 / §16.1), the schema
// validator shared by the build and the per-match registry, and DUEL card definitions.
//
// WHY CODE, NOT data/*.json: same reason as spellCards.js — AGENTS.md forbids hand-editing generated data. The 五元组 are
// authored here and MERGED INTO data/duelx/ by server/duelx/merge.js `applyDuelContent`, so the pool carries them and a
// runtime reader (server/duelx/meta.js) never has to reconstruct them.
//
// Shape (one tuple = one effect):
//   {
//     id: 'duelx.<effectId>',     // registered as 'effect:<id>' — must satisfy effectsMeta's KEY_RE
//     phase: 'prep' | 'combat',   // M1 executes 'prep' only; 'combat' waits for M2's battle-side mounting
//     trigger: 'onActivate' | 'onRoundStart' | 'onSold' | 'onEquip' | 'onDeploy' | 'aura' | 'onKill' | 'onDown' | 'onLeak',
//     cost: null | { funds?: number, discard?: number, sacrifice?: number },
//     condition: null | { fieldIs?, fieldAtLeast?, tierAtLeast?, equipped?, graveChessField?, boardFieldAtLeast? },
//     op: { kind, … },            // see EFFECT_OPS; per-kind numbers are validated below
//     limit: null | { per: 'turn' | 'game', n: number },
//   }
//
// The 五元组 is DATA, not code: nothing here runs a match. server/duelx/meta.js turns each tuple into a registry handler on
// the room's own per-match registry (never the process-wide singleton — M1-PLAN §3 M1d / K5), and M1d-B adds the
// `g.activate` protocol that lets a player pay a cost and fire an `onActivate` tuple.
//
// 确定性: pure data + pure functions. No clock, no Math.random, no fs (M1-PLAN §6 确定性四律 ①); the pool bytes depend
// only on this file, so tools/build-duelx.mjs stays idempotent.

import { OPERATOR_CARDS } from './operatorCards.js';
import { spellTrapRecords } from './spellCards.js';
import { DUEL_GRAVE_REASONS as GRAVE } from '../../shared/duel-rules.js';

const GRAVE_FILTERS = new Set([GRAVE.EFFECT, GRAVE.COST, GRAVE.SACRIFICE, GRAVE.DETACH, 'any']);

/** The two execution phases of the design (M1 = prep only). */
export const EFFECT_PHASES = Object.freeze(['prep', 'combat']);
export const EFFECT_REGIONS = Object.freeze(['board', 'hand', 'grave', 'exile']);

/**
 * The design's trigger vocabulary (PLAN-OVERLAY §3.1). `onActivate` is the player-driven one (M1d-B's `g.activate`);
 * `onRoundStart` / `onSold` / `onEquip` / `onDeploy` are engine hooks that already exist (effectsMeta.js HOOKS);
 * `onKill` / `onDown` / `onLeak` / `aura` belong to the battle side (M2).
 */
export const EFFECT_TRIGGERS = Object.freeze([
  'onActivate', 'onRoundStart', 'onSold', 'onEquip', 'onDeploy', 'aura', 'onKill', 'onDown', 'onLeak',
  'onBeforeLeak', 'onBeforeLethalDamage', 'onExitWarning',
  // M2-Core: 任意一张牌进入墓地时（整备期专用；millDeck / toGrave 都走它）
  'onToGrave', 'onSelfToGrave', 'onThaw', 'onSelfToHand',
  'onNormalSummon', 'onSpecialSummon',
]);

/** The legal `op.kind` values (PLAN-OVERLAY §3.1 / §16.1). */
export const EFFECT_OPS = Object.freeze([
  'operatorCard', 'normalSpell', 'placeSpell', 'setTrap', 'search', 'draw', 'summon', 'deploySelf', 'bounceHand', 'bounceDeck', 'revive',
  'funds', 'buffAtk', 'buffDef', 'buffRange', 'trapLeak', 'damage', 'heal', 'stun', 'slow',
  // M2-Core 整备原语：指示物 / 跨回合冻结 / 堆墓 / 炼金 / 召龙 / 额外召唤
  'addCounter', 'freezeCard', 'mill', 'addAlchemy', 'transmuteAlchemy', 'summonDragon', 'extraSummon',
  'grantExtraNormal', 'excavate', 'reorderTop', 'sendDeckToGrave',
  'shortenFreeze', 'equipFrom', 'transferEquip', 'attachMaterial', 'detachMaterial', 'replaceHost',
  'addPersonalCounter', 'trapLethal', 'boostZone', 'exitZone',
  'choose', 'sequence', 'optional', 'if',
  'summonHand', 'recover', 'freezeSelected', 'discountSummon', 'handBottom', 'snapshotBuff',
]);

/** Who an op applies to (M2b: the battle-side tuples). */
export const EFFECT_TARGETS = Object.freeze(['self', 'field', 'allies', 'nearest']);

/** Condition fields a tuple may carry — the closed set the interpreter knows how to read. */
export const EFFECT_CONDITIONS = Object.freeze([
  'fieldIs', 'fieldAtLeast', 'tierAtLeast', 'equipped', 'graveChessField', 'boardFieldAtLeast',
  // M2-Core: 整备指示物 / 炼金槽
  'counterAtLeast', 'alchemyAtLeast', 'graveReason', 'bounceReason',
  'distinct', 'distinctBoardEquipment', 'normalSummonedThisRound', 'activatedFieldsThisRound',
  'distinctActivated', 'thawedThisRound',
]);

/** The counter keys an operator can carry in 整备 (炎层 / 子弹). */
export const DUEL_COUNTER_KEYS = Object.freeze(['yan', 'ammo']);
/** The alchemy units 伊比利亚 can put into the slot. */
export const DUEL_ALCHEMY_UNITS = Object.freeze(['corrode', 'amplify', 'stasis']);

/**
 * effectsMeta.js's KEY_RE, duplicated on purpose: that module does not export the pattern and this module must not import
 * it (the build tool would drag the whole meta content chain in). The duplication is pinned by test/duelx.test.js, which
 * registers every id through the real `MetaRegistry`.
 */
const META_KEY_RE = /^(garrison|band|bond|item|choice|effect|global|jibian):[A-Za-z0-9_\-.:#]+$/;
/** `duelx.` + a slug of ASCII letters / digits / `_ - . : #` — the tail `KEY_RE` accepts after `effect:`. */
const EFFECT_ID_RE = /^duelx\.[A-Za-z0-9_\-.:#]+$/;
/** A deck field id (`skillfulShip`, `egirShip`, …): camelCase, never empty. */
const FIELD_RE = /^(?!all$)[a-z][A-Za-z0-9]*$/;
const EFFECT_KEYS = new Set(['id', 'phase', 'trigger', 'cost', 'costOptions', 'condition', 'op', 'limit', 'regions', 'lock']);

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isNonNegInt = (v) => Number.isInteger(v) && v >= 0;
const isPosInt = (v) => Number.isInteger(v) && v > 0;
const isRatio = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 1;
/** A scale factor: above 1 is legal (`damage` pays `atk × pct`), so this is not a ratio. */
const isScale = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 10;

/** `throw new TypeError('effects: <where>: <why>')` — the one error shape this module raises. */
function bad(where, why) {
  throw new TypeError(`effects: ${where}: ${why}`);
}

/**
 * Validate one 五元组 and hand it back. Throws a `TypeError` on anything the interpreter could not read, including an id
 * the registry would refuse (`effect:<id>` must match effectsMeta's `KEY_RE`, or `register()` throws at match creation —
 * far too late to notice).
 * @param {any} ef the tuple
 * @returns {Readonly<any>} the same tuple (frozen)
 */
export function validateDuelEffect(ef) {
  if (!isPlainObject(ef)) bad('effect', 'must be an object');
  for (const key of Object.keys(ef)) if (!EFFECT_KEYS.has(key)) bad(`effect ${String(ef.id)}`, `unknown key '${key}'`);
  if (typeof ef.id !== 'string' || !EFFECT_ID_RE.test(ef.id)) bad('effect id', `'${String(ef.id)}' must look like duelx.<slug>`);
  if (!META_KEY_RE.test(`effect:${ef.id}`)) bad(`effect ${ef.id}`, 'effect:<id> would be refused by MetaRegistry (KEY_RE)');
  if (!EFFECT_PHASES.includes(ef.phase)) bad(`effect ${ef.id}`, `phase '${String(ef.phase)}' is not ${EFFECT_PHASES.join('|')}`);
  if (!EFFECT_TRIGGERS.includes(ef.trigger)) bad(`effect ${ef.id}`, `trigger '${String(ef.trigger)}' is not in the vocabulary`);

  const where = `effect ${ef.id}`;
  if (Object.hasOwn(ef, 'regions') && (!Array.isArray(ef.regions) || !ef.regions.length
    || new Set(ef.regions).size !== ef.regions.length || !ef.regions.every((r) => EFFECT_REGIONS.includes(r)))) {
    bad(where, 'invalid regions');
  }
  if (ef.cost != null) {
    if (!isPlainObject(ef.cost)) bad(where, 'cost must be null or an object');
    if (ef.cost.banishSelf && ef.cost.returnSelfDeckBottom) bad(where, 'conflicting self movement costs');
    for (const key of Object.keys(ef.cost)) {
      if (key === 'sendEquip') {
        const payment = ef.cost.sendEquip;
        if (!isPlainObject(payment) || !['hand', 'board'].includes(payment.from)
          || !isPosInt(payment.n) || payment.n > 4) bad(where, 'invalid equipment payment');
        continue;
      }
      if (key === 'filter' || key === 'graveCost') {
        const filter = ef.cost[key];
        if (!isPlainObject(filter) || (filter.field != null && !FIELD_RE.test(filter.field))
          || (filter.cardType != null && !['chess', 'SPELL'].includes(filter.cardType))
          || (key === 'graveCost' && (!['banish', 'recycle'].includes(filter.action)
            || (filter.n != null && !isPosInt(filter.n))))) bad(where, 'invalid cost filter');
        continue;
      }
      if (key === 'banishSelf' || key === 'returnSelfDeckBottom') {
        if (typeof ef.cost[key] !== 'boolean') bad(where, 'self movement cost must be boolean');
        continue;
      }
      if (key === 'reveal') {
        const r = ef.cost.reveal;
        if (isPosInt(r)) continue;
        if (!isPlainObject(r) || !isPosInt(r.n) || Object.keys(r).some((k) => !['n', 'kind', 'field'].includes(k))
          || ('field' in r && (typeof r.field !== 'string' || !FIELD_RE.test(r.field)))
          || ('kind' in r && (typeof r.kind !== 'string' || !r.kind.trim()))) bad(where, 'invalid cost.reveal');
        continue;
      }
      if (key === 'counter') {
        // M2-Core: 消耗整备指示物（炎层 / 子弹）—— 与 funds / discard 可自由组合
        const c = ef.cost.counter;
        if (!isPlainObject(c) || !DUEL_COUNTER_KEYS.includes(c.key) || !isPosInt(c.n)) bad(where, 'cost.counter must be { key: yan|ammo, n > 0 }');
        continue;
      }
      if (key === 'bounce' || key === 'detach') {
        if (key === 'bounce' ? ![true, 1].includes(ef.cost[key]) : !isPosInt(ef.cost[key])) bad(where, 'invalid movement cost');
        continue;
      }
      if (!['funds', 'discard', 'sacrifice'].includes(key)) bad(where, `cost.${key} is not a supported cost`);
      if (!isNonNegInt(ef.cost[key])) bad(where, `cost.${key} must be a non-negative integer`);
    }
  }
  if (ef.condition != null) {
    if (!isPlainObject(ef.condition)) bad(where, 'condition must be null or an object');
    for (const key of Object.keys(ef.condition)) {
      if (!EFFECT_CONDITIONS.includes(key)) bad(where, `condition.${key} is not a supported condition`);
      const v = ef.condition[key];
      if (key === 'distinct') {
        if (!isPlainObject(v) || v.zone !== 'grave' || !isPosInt(v.n)
          || (v.field != null && !FIELD_RE.test(v.field))
          || (v.kind != null && !['chess', 'operator', 'item', 'SPELL', 'TRAP', 'EQUIP'].includes(v.kind))) bad(where, 'invalid distinct');
      } else if (key === 'distinctBoardEquipment') {
        if (!isPosInt(v)) bad(where, 'invalid distinctBoardEquipment');
      } else if (key === 'bounceReason') {
        if (!['effect', 'cost'].includes(v)) bad(where, 'invalid bounceReason');
      } else if (key === 'graveReason') {
        if (!GRAVE_FILTERS.has(v)) bad(where, 'invalid condition.graveReason');
      } else if (key === 'distinctActivated' || key === 'activatedFieldsThisRound' || key === 'fieldAtLeast' || key === 'boardFieldAtLeast') {
        if (!isPlainObject(v) || typeof v.field !== 'string' || !FIELD_RE.test(v.field) || !isPosInt(v.n)) {
          bad(where, `condition.${key} must be { field, n > 0 }`);
        }
        if (key === 'distinctActivated' && v.zone != null && v.zone !== 'grave') bad(where, 'invalid activation zone');
      } else if (key === 'thawedThisRound' && isPlainObject(v)) {
        if ((v.field != null && !FIELD_RE.test(v.field)) || !isPosInt(v.minActualRounds)) bad(where, 'invalid thaw history');
      } else if (key === 'thawedThisRound' || key === 'normalSummonedThisRound' || key === 'fieldIs' || key === 'graveChessField') {
        if (typeof v !== 'string' || !FIELD_RE.test(v)) bad(where, `condition.${key} must be a field id`);
      } else if (key === 'tierAtLeast') {
        if (!isPosInt(v) || v > 6) bad(where, 'condition.tierAtLeast must be 1..6');
      } else if (key === 'equipped') {
        if (typeof v !== 'boolean') bad(where, 'condition.equipped must be a boolean');
      } else if (key === 'counterAtLeast') {
        if (!isPlainObject(v) || !DUEL_COUNTER_KEYS.includes(v.key) || !isNonNegInt(v.n)) bad(where, 'condition.counterAtLeast must be { key: yan|ammo, n >= 0 }');
      } else if (key === 'alchemyAtLeast') {
        if (!isNonNegInt(v)) bad(where, 'condition.alchemyAtLeast must be a non-negative integer');
      }
    }
  }
  if (!isPlainObject(ef.op) || !EFFECT_OPS.includes(ef.op.kind)) bad(where, `op.kind must be one of ${EFFECT_OPS.join('/')}`);
  const op = { ...ef.op };
  if (op.kind === 'operatorCard' && (!op.key || !op.text || !op.event || ef.limit?.scope !== 'cardName'
    || ef.phase !== 'prep' || ef.trigger !== 'onActivate' || ef.regions?.length !== 1)) bad(where, 'invalid operator card');
  if (op.kind === 'normalSpell') {
    const spec = authoredSpells[(op.key?.startsWith('staple_') ? 'duelx:' : 'duelx:spell_') + op.key]?.effect;
    if (spec?.op.kind !== 'normalSpell' || spec.id !== ef.id || spec.op.text !== op.text
      || ef.phase !== 'prep' || ef.trigger !== 'onActivate' || ef.regions?.length !== 1 || ef.regions[0] !== 'hand'
      || ef.cost?.funds !== spec.cost?.funds || ef.limit?.scope !== 'cardName' || ef.limit.per !== spec.limit.per || ef.limit.n !== 1) {
      bad(where, 'invalid normal spell');
    }
  }
  if (op.kind === 'placeSpell' && (ef.phase !== 'prep' || ef.trigger !== 'onActivate'
    || !Object.values(authoredSpells).some((r) => r.effect?.op.kind === 'placeSpell'
      && r.effect.op.key === op.key && r.effect.id === ef.id && r.desc === op.text))) bad(where, 'invalid persistent spell');
  if (op.kind === 'setTrap' && (ef.phase !== 'combat' || ef.trigger !== 'onActivate'
    || !Object.values(authoredSpells).some((r) => r.effect?.op?.key === op.key && r.effect.id === ef.id
      && r.continuous === op.continuous && r.effect.op.text === op.text))) bad(where, 'invalid defense trap');
  // Branches are partial tuples. Validate nested operations through the same schema as leaf effects.
  const child = (part) => validateDuelEffect({ id: ef.id, phase: ef.phase, trigger: ef.trigger, ...part });
  if (op.kind === 'choose') {
    if (!Array.isArray(op.branches) || !op.branches.length || op.branches.length > 10) bad(where, 'invalid branches');
    op.branches = Object.freeze(op.branches.map((b) => {
      if (!isPlainObject(b) || Object.keys(b).some((k) => !['condition', 'cost', 'lock', 'op'].includes(k))
        || b.op?.kind === 'choose') bad(where, 'invalid branch');
      const checked = child(b);
      return Object.freeze(Object.fromEntries(Object.keys(b).map((k) => [k, checked[k]])));
    }));
  } else if (op.kind === 'sequence') {
    if (!Array.isArray(op.steps) || !op.steps.length) bad(where, 'invalid steps');
    op.steps = Object.freeze(op.steps.map((step) => {
      if (!isPlainObject(step)) bad(where, 'invalid step');
      const inner = step.kind ? step : step.op;
      if (inner?.kind === 'choose' || step.cost || step.lock) bad(where, 'invalid step');
      const condition = step.if ?? step.condition;
      const checked = child({ op: inner, condition });
      if (step.optional != null && typeof step.optional !== 'boolean') bad(where, 'invalid optional flag');
      if (step.kind) return checked.op;
      return Object.freeze({ op: checked.op, optional: !!step.optional, if: checked.condition });
    }));
  } else if (op.kind === 'optional' || op.kind === 'if') {
    const condition = op.condition ?? op.if;
    if ((op.kind === 'if' && !condition) || op.op?.kind === 'choose') bad(where, 'invalid conditional step');
    const checked = child({ condition, op: op.op });
    op.op = checked.op;
    if (condition) op.condition = checked.condition;
  }
  if (Object.hasOwn(op, 'graveReason') && !GRAVE_FILTERS.has(op.graveReason)) bad(where, 'invalid op.graveReason');
  if (op.n != null && !isNonNegInt(op.n)) bad(where, 'op.n must be a non-negative integer');
  if (op.pick != null && !isPosInt(op.pick)) bad(where, 'op.pick must be a positive integer');
  if (op.field === 'all') {
    if (op.kind !== 'buffAtk') bad(where, "op.field 'all' is reserved for buffAtk");
  } else if (op.field != null && (typeof op.field !== 'string' || !FIELD_RE.test(op.field))) {
    bad(where, 'op.field must be a field id');
  }
  if (op.thawField != null && !FIELD_RE.test(op.thawField)) bad(where, 'invalid thaw field');
  if (op.cardType != null && !['chess', 'SPELL', 'EQUIP'].includes(op.cardType)) bad(where, 'invalid card filter');
  if (op.kind === 'freezeSelected' && (!['deck', 'exile'].includes(op.from) || !isPosInt(op.rounds))) bad(where, 'invalid freeze');
  if (op.kind === 'snapshotBuff' && (!['atkPct', 'defPct', 'artsPct'].includes(op.stat) || !isRatio(op.pct))) bad(where, 'invalid snapshot');
  if (op.kind === 'discountSummon' && (!op.field || !isPosInt(op.n))) bad(where, 'invalid discount');
  if (op.copyRatio != null && !isRatio(op.copyRatio)) bad(where, 'invalid copy ratio');
  if (op.maxTier != null && (!isPosInt(op.maxTier) || op.maxTier > 6)) bad(where, 'invalid maximum tier');
  if (op.tokenId != null && (typeof op.tokenId !== 'string' || !op.tokenId)) bad(where, 'op.tokenId must be a non-empty string');
  if (op.hpRatio != null && !isRatio(op.hpRatio)) bad(where, 'op.hpRatio must be in (0, 1]');
  if (op.pct != null && !isScale(op.pct)) bad(where, 'op.pct must be a scale in (0, 10]');
  if (op.slowPct != null && !isRatio(op.slowPct)) bad(where, 'op.slowPct must be in (0, 1]');
  if (op.dmg != null && !isNonNegInt(op.dmg)) bad(where, 'op.dmg must be a non-negative integer');
  if (op.dur != null && !(typeof op.dur === 'number' && Number.isFinite(op.dur) && op.dur > 0)) bad(where, 'op.dur must be a positive number');
  if (op.stunDur != null && !(typeof op.stunDur === 'number' && Number.isFinite(op.stunDur) && op.stunDur > 0)) bad(where, 'op.stunDur must be a positive number');
  if (op.target != null && !EFFECT_TARGETS.includes(op.target)) bad(where, `op.target must be one of ${EFFECT_TARGETS.join('/')}`);
  if (op.hp != null && !isPosInt(op.hp)) bad(where, 'op.hp must be a positive integer');
  // ---- M2-Core 整备原语 ----
  if (op.kind === 'addPersonalCounter') {
    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(op.key ?? '') || !isPosInt(op.cap) || !isPosInt(op.n)) bad(where, 'invalid personal counter');
    for (const k of ['atkPct', 'defPct', 'hpPct', 'artsPct', 'aspd', 'aspdPct', 'shieldRatio']) {
      if (op[k] != null && (!Number.isFinite(op[k]) || op[k] < 0)) bad(where, 'invalid personal bonus');
    }
    if (op.shieldRatio && !(op.dur > 0)) bad(where, 'shield requires duration');
  }
  if (op.kind === 'trapLethal' && !['negate', 'half'].includes(op.mode)) bad(where, 'invalid lethal trap');
  if (op.kind === 'trapLethal' && ((op.minTier != null && (!isPosInt(op.minTier) || op.minTier > 6))
    || (op.hasMaterials != null && typeof op.hasMaterials !== 'boolean'))) bad(where, 'invalid lethal filter');
  if (op.kind === 'trapLeak') {
    if (op.scale != null) {
      const { key, per, cap } = op.scale;
      if (!['yan', 'distinctBoardEquipment', 'distinctExcavatedSargon', 'ammoSpentThisRound', 'distinctBoardLethania'].includes(key)
        || !isPosInt(per) || (cap != null && !isPosInt(cap))) bad(where, 'invalid snapshot scale');
      op.scale = Object.freeze({ ...op.scale });
    }
    if (op.minGraveKazimierz != null && !isPosInt(op.minGraveKazimierz)) bad(where, 'invalid slow threshold');
  }
  if (op.kind === 'boostZone') {
    for (const k of ['durationBonus', 'powerPct']) {
      if (op[k] != null && (!Number.isFinite(op[k]) || op[k] < 0)) bad(where, 'invalid zone bonus');
    }
    if (op.extra != null && typeof op.extra !== 'boolean') bad(where, 'invalid extra zone');
  }
  if (op.kind === 'addCounter' || op.kind === 'useCounter') {
    if (!DUEL_COUNTER_KEYS.includes(op.key) || !isPosInt(op.n)) bad(where, `${op.kind} must be { key: yan|ammo, n > 0 }`);
  }
  if (op.bounceReason !== undefined && !['effect', 'cost'].includes(op.bounceReason)) bad(where, 'invalid bounceReason');
  if (['shortenFreeze', 'detachMaterial'].includes(op.kind) && op.n !== undefined && !isPosInt(op.n)) bad(where, 'invalid count');
  if (['equipFrom', 'attachMaterial', 'replaceHost'].includes(op.kind)) {
    const zones = op.kind === 'equipFrom' ? ['hand', 'deck', 'grave', 'frozen'] : ['hand', 'deck', 'grave'];
    if (op.from !== undefined && !zones.includes(op.from)) bad(where, 'invalid source zone');
    for (const k of ['fromSacrifice', 'restrictDeckEquipThisRound']) {
      if (op[k] !== undefined && typeof op[k] !== 'boolean') bad(where, 'invalid equipment flag');
    }
    if (op.fromSacrifice && (op.kind !== 'equipFrom' || !ef.cost?.sacrifice || (op.from && op.from !== 'grave'))) bad(where, 'invalid fromSacrifice');
    if (op.from === 'frozen' && ef.trigger !== 'onThaw') bad(where, 'frozen equipment requires onThaw');
  }
  if (op.kind === 'freezeCard') {
    if (op.rounds !== undefined && !isPosInt(op.rounds)) bad(where, 'invalid freeze duration');
    if (op.scope !== 'hand' && op.scope !== 'deckTop') bad(where, "freezeCard.scope must be 'hand' or 'deckTop'");
    if (op.bonus != null && !['freeDeploy', 'funds', 'draw'].includes(op.bonus)) bad(where, 'freezeCard.bonus must be freeDeploy|funds|draw');
    if (op.n != null && !isPosInt(op.n)) bad(where, 'freezeCard.n must be a positive integer');
  }
  if (op.kind === 'mill' && !isPosInt(op.n)) bad(where, 'mill.n must be a positive integer');
  if (op.kind === 'addAlchemy' && !DUEL_ALCHEMY_UNITS.includes(op.unit)) bad(where, `addAlchemy.unit must be one of ${DUEL_ALCHEMY_UNITS.join('/')}`);
  if (op.kind === 'transmuteAlchemy' && !isPosInt(op.minUnits)) bad(where, 'transmuteAlchemy.minUnits must be a positive integer');
  if (op.kind === 'summonDragon') {
    if (typeof op.dragonId !== 'string' || !op.dragonId) bad(where, 'summonDragon.dragonId must be a non-empty string');
    if (op.atkScale != null && !isScale(op.atkScale)) bad(where, 'summonDragon.atkScale must be a scale in (0, 10]');
  }
  const fieldsOk = (v) => Array.isArray(v) && v.every((f) => typeof f === 'string' && FIELD_RE.test(f));
  const tierOk = (v) => isPosInt(v) && v <= 6;
  if (op.kind === 'bounceHand' && ((op.fields != null && (!fieldsOk(op.fields) || !op.fields.length || op.field))
    || (op.excludeSelf != null && typeof op.excludeSelf !== 'boolean'))) bad(where, 'invalid bounce filter');
  const lock = ef.lock ?? op.lock;
  if (lock != null) {
    if (!isPlainObject(lock) || !['fullRound', 'after'].includes(lock.scope)
      || (lock.fields != null && !fieldsOk(lock.fields)) || (lock.minTier != null && !tierOk(lock.minTier))
      || (lock.source != null && !['hand', 'grave', 'deck', 'exile', 'host'].includes(lock.source))
      || (ef.lock && op.lock)) bad(where, 'invalid summon lock');
  }
  if (op.kind === 'extraSummon' || op.kind === 'grantExtraNormal') {
    if ((op.n !== undefined && op.n !== 1) || (op.kind === 'extraSummon' && op.n !== 1)
      || (op.allowedFields != null && (!fieldsOk(op.allowedFields) || !op.allowedFields.length))
      || (op.maxTier != null && !tierOk(op.maxTier))) bad(where, 'invalid extra normal permit');
  }
  if (['excavate', 'reorderTop'].includes(op.kind) && !isPosInt(op.n)) bad(where, 'invalid op.n');
  if (op.kind === 'excavate' && (!isPosInt(op.pick) || op.pick > op.n || !['hand', 'board'].includes(op.to))) {
    bad(where, 'invalid excavate selection');
  }
  if (op.kind === 'sendDeckToGrave' && ((op.n !== undefined && op.n !== 1)
    || [op.tier, op.minTier, op.maxTier].some((v) => v != null && !tierOk(v))
    || op.minTier > op.maxTier || (op.excludeSameName != null && typeof op.excludeSameName !== 'boolean'))) {
    bad(where, 'invalid sendDeckToGrave filter');
  }

  if (ef.limit != null) {
    if (!isPlainObject(ef.limit)) bad(where, 'limit must be null or an object');
    if (Object.hasOwn(ef.limit, 'passive') && typeof ef.limit.passive !== 'boolean') bad(where, 'limit.passive must be boolean');
    if (ef.limit.per !== 'turn' && ef.limit.per !== 'game') bad(where, "limit.per must be 'turn' or 'game'");
    if (!isPosInt(ef.limit.n)) bad(where, 'limit.n must be a positive integer');
    if (Object.hasOwn(ef.limit, 'scope') && !['instance', 'cardName'].includes(ef.limit.scope)) {
      bad(where, "limit.scope must be 'instance' or 'cardName'");
    }
    if (Object.hasOwn(ef.limit, 'sharedGroup') && (typeof ef.limit.sharedGroup !== 'string' || !ef.limit.sharedGroup.trim())) {
      bad(where, 'limit.sharedGroup must be a non-empty string');
    }
  }
  let costOptions;
  if (ef.costOptions != null) {
    if (!Array.isArray(ef.costOptions) || ef.costOptions.length !== 2 || op.kind === 'choose'
      || Object.keys(ef.cost ?? {}).some((key) => key !== 'funds')) bad(where, 'invalid cost options');
    costOptions = Object.freeze(ef.costOptions.map((choice) => {
      if (!isPlainObject(choice) || Object.keys(choice).length !== 1
        || !(choice.counter || choice.sendEquip)) bad(where, 'invalid payment option');
      const checked = validateDuelEffect({ ...ef, costOptions: undefined, cost: choice }).cost;
      const key = choice.counter ? 'counter' : 'sendEquip';
      return Object.freeze({ [key]: Object.freeze({ ...checked[key] }) });
    }));
  }
  const cost = ef.cost == null ? null : { ...ef.cost };
  if (isPlainObject(cost?.reveal)) cost.reveal = Object.freeze({ ...cost.reveal });
  return Object.freeze({
    ...ef, ...(ef.regions ? { regions: Object.freeze([...ef.regions]) } : {}),
    ...(costOptions ? { costOptions } : {}),
    cost: cost && Object.freeze(cost), condition: ef.condition == null ? null : Object.freeze({ ...ef.condition }),
    op: Object.freeze({ ...op }), limit: ef.limit == null ? null : Object.freeze({ ...ef.limit }),
  });
}

const authoredSpells = spellTrapRecords();

/** Blank cards register no handlers. Future authored tuples use the same validation as injected test cards. */
export function spellEffectsFor(id) {
  const rec = typeof id === 'string' ? authoredSpells[id] : id;
  if (!isPlainObject(rec) || !Object.hasOwn(authoredSpells, rec.id)) throw new TypeError('effects: unknown spell ' + String(id));
  const list = rec.effects ?? (rec.effect ? [rec.effect] : []);
  if (!Array.isArray(list)) throw new TypeError('effects: invalid spell effects');
  return Object.freeze(list.map((ef) => validateDuelEffect(ef)));
}

export function spellEffectFor(id) {
  return spellEffectsFor(id)[0] ?? null;
}

/** Turn one authored spec into its validated tuple (the id is derived, never typed twice). */
function operatorTuple(key, spec, phase = 'prep') {
  const charId = key.split(':')[1];
  const { slug, trigger, cost, condition, op, limit, ...fields } = spec;
  return validateDuelEffect({
    id: `duelx.op_${charId}_${slug}`,
    phase,
    trigger, cost: cost ?? null, condition: condition ?? null, op, limit: limit ?? null,
    ...fields,
  });
}

/**
 * @param {ReadonlyArray<{key: string, effects: any[]}>} specs
 * @param {'prep'|'combat'} phase
 * @returns {Readonly<Record<string, ReadonlyArray<any>>>}
 */
export function compileOperatorEffects(specs, phase) {
  return Object.freeze(Object.fromEntries(specs.map(({ key, effects }) => [
    key, Object.freeze(effects.map((e) => operatorTuple(key, e, phase))),
  ])));
}

// Optional triggers are reserved in the round ledger and explicitly activated by their owner.
const zones = { h: 'hand', g: 'grave', e: 'grave', d: 'grave', z: 'exile' };
export const OPERATOR_PREP_EFFECTS = compileOperatorEffects(OPERATOR_CARDS.map(([key, desc, rules]) => {
  const texts = desc.split(/[①②③④]：/).slice(1);
  if (texts.length !== rules.length) throw new Error('operator clauses: ' + key);
  const effects = rules.map((rule, i) => {
    const [event, action, yan, funds, per] = rule.split(':');
    return {
      slug: 'card_' + (i + 1), trigger: 'onActivate', regions: [zones[event] ?? 'board'],
      cost: Number(funds) ? { funds: Number(funds) } : null,
      op: { kind: 'operatorCard', key: action, event, yan: Number(yan || 0), text: texts[i], number: i + 1 },
      limit: { scope: 'cardName', per: per === 'game' ? 'game' : 'turn', n: action === 'silence' ? 2 : 1, passive: event === 'p' },
    };
  });
  return { key, effects };
}), 'prep');
export const OPERATOR_COMBAT_EFFECTS = compileOperatorEffects([], 'combat');

/**
 * The 干员 effects authored for one pool key (a copy — a reader must not be able to mutate the authoring source).
 * @param {string} key a pool chess key (`p1:char_017_huang`)
 * @returns {ReadonlyArray<any>}
 */
export function effectsForChess(key) {
  if (typeof key !== 'string') return Object.freeze([]);
  const prep = OPERATOR_PREP_EFFECTS[key] || [];
  const combat = OPERATOR_COMBAT_EFFECTS[key] || [];
  if (prep.length + combat.length > 4) throw new Error(key + ' exceeds four operator effects');
  return Object.freeze([...prep, ...combat]);
}

/**
 * Every 五元组 the play set defines, spells first then 干员 (stable order, so a registry built twice holds the same keys in
 * the same order).
 *
 * It reads the POOL when it is handed one (the tuples merge.js wrote are the single truth after a build) and falls back to
 * the authoring source when it is not (`registerDuelMeta(reg)` with no data).
 * @param {Record<string, any>} [chessTable] the pool's chess table
 * @param {Record<string, any>} [itemTable] the pool's item table
 * @returns {Array<Readonly<any>>}
 */
export function allDuelEffects(chessTable = null, itemTable = null) {
  /** @type {Array<Readonly<any>>} */
  const out = [];
  const items = isPlainObject(itemTable) ? itemTable : spellTrapRecords();
  for (const id of Object.keys(items).sort()) {
    if (!id.startsWith('duelx:')) continue;
    const rec = items[id];
    if (!isPlainObject(rec) || (rec.itemType !== 'SPELL' && rec.itemType !== 'TRAP')) continue;
    out.push(...spellEffectsFor(rec));
  }
  const chess = isPlainObject(chessTable) ? chessTable : null;
  if (chess) {
    for (const key of Object.keys(chess).sort()) {
      const rec = chess[key];
      const list = isPlainObject(rec) && Array.isArray(rec.effects) ? rec.effects : effectsForChess(key);
      for (const ef of list) out.push(validateDuelEffect(ef));
    }
  } else {
    for (const key of Object.keys(OPERATOR_PREP_EFFECTS).sort()) for (const ef of OPERATOR_PREP_EFFECTS[key]) out.push(ef);
  }
  return out;
}
