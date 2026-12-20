// Historical effects for exercising the interpreter and UI without registering them in DUEL.
import { validateDuelEffect } from '../../server/duelx/effects.js';

const STAPLE_EFFECT_SPECS = Object.freeze({
  'duelx:staple_1': {
    id: 'duelx.staple_1_draw', phase: 'prep', trigger: 'onActivate', cost: { funds: 1, discard: 1 },
    condition: null, op: { kind: 'draw', n: 2 }, limit: { scope: 'cardName', per: 'turn', n: 1 },
  },
  'duelx:staple_2': {
    id: 'duelx.staple_2_revive', phase: 'prep', trigger: 'onActivate', cost: { funds: 3 },
    condition: null, op: { kind: 'revive', field: null, hpRatio: 0.5 }, limit: { scope: 'cardName', per: 'game', n: 1 },
  },
  'duelx:staple_3': {
    id: 'duelx.staple_3_summon', phase: 'prep', trigger: 'onActivate', cost: { funds: 2 },
    condition: null, op: { kind: 'grantExtraNormal', n: 1 }, limit: { scope: 'cardName', per: 'turn', n: 1 },
  },
  'duelx:staple_4': {
    id: 'duelx.staple_4_bounce', phase: 'prep', trigger: 'onActivate', cost: { funds: 1 },
    condition: null, op: { kind: 'bounceHand', field: null }, limit: { scope: 'cardName', per: 'turn', n: 1 },
  },
  'duelx:staple_5': {
    id: 'duelx.staple_5_buff', phase: 'combat', trigger: 'onActivate', cost: { funds: 2 },
    condition: null, op: { kind: 'buffAtk', field: 'all', pct: 0.15 }, limit: { scope: 'cardName', per: 'game', n: 1 },
  },
  'duelx:staple_6': {
    id: 'duelx.staple_6_trap', phase: 'combat', trigger: 'onBeforeLeak', cost: { funds: 2 },
    condition: null, op: { kind: 'trapLeak', dmg: 80 }, limit: { scope: 'cardName', per: 'game', n: 1 },
  },
  'duelx:staple_7': {
    id: 'duelx.staple_7_trap', phase: 'combat', trigger: 'onBeforeLeak', cost: { funds: 1 },
    condition: null, op: { kind: 'trapLeak', dmg: 35, slowPct: 0.5, dur: 4 }, limit: { scope: 'cardName', per: 'turn', n: 1 },
  },
  'duelx:staple_8': {
    id: 'duelx.staple_8_trap', phase: 'combat', trigger: 'onBeforeLeak', cost: { funds: 1, discard: 1 },
    condition: null, op: { kind: 'trapLeak', dmg: 100, slowPct: 0.3, dur: 3 }, limit: { scope: 'cardName', per: 'game', n: 1 },
  },
});

// Snapshot coefficients are evaluated once when battle content is installed.
const FIELD_TRAPS = Object.freeze({
  yanShip: { kind: 'trapLeak', dmg: 60, scale: { key: 'yan', per: 10 } },
  victoriaShip: { kind: 'trapLeak', dmg: 60, scale: { key: 'distinctBoardEquipment', per: 20 } },
  sargonShip: { kind: 'trapLeak', dmg: 60, scale: { key: 'distinctExcavatedSargon', per: 10, cap: 50 } },
  kazimierzShip: { kind: 'trapLeak', dmg: 60, minGraveKazimierz: 5, slowPct: 0.5, dur: 4 },
  lateranoShip: { kind: 'trapLeak', dmg: 80, scale: { key: 'ammoSpentThisRound', per: 10, cap: 50 } },
  lethaniaShip: { kind: 'trapLeak', dmg: 0, scale: { key: 'distinctBoardLethania', per: 30 } },
  siracusaShip: { kind: 'trapLeak', dmg: 60, slowPct: 0.4, dur: 3 },
  skillfulShip: { kind: 'trapLeak', dmg: 50, slowPct: 0.4, dur: 3 },
  preciShip: { kind: 'trapLeak', dmg: 100 },
  arcaneShip: { kind: 'trapLeak', dmg: 70, slowPct: 0.3, dur: 3 },
  swiftShip: { kind: 'trapLeak', dmg: 0, slowPct: 0.6, dur: 4 },
  raidShip: { kind: 'trapLeak', dmg: 100, stunDur: 1 },
  kjeragShip: { kind: 'trapLethal', mode: 'half', field: 'kjeragShip' },
  egirShip: { kind: 'trapLethal', mode: 'half', hasMaterials: true },
  ursusShip: { kind: 'trapLethal', mode: 'negate', field: 'ursusShip', minTier: 4 },
  steadShip: { kind: 'trapLethal', mode: 'half', field: 'steadShip' },
  iberiaShip: { kind: 'exitZone' },
});

// Field spells are indexed by pool id, independent of the original prototype class.
function fieldSpellEffects(rec) {
  const field = rec.field;
  const search = (maxTier = 3) => ({ kind: 'search', field, cardType: 'chess', maxTier, allMatches: true, pick: 1 });
  const summon = (maxTier = 3) => ({ kind: 'summonHand', field, maxTier });
  const revive = { kind: 'revive', field, maxTier: 3, hpRatio: 0.5 };
  const recover = { kind: 'recover', field, cardType: 'chess', maxTier: 3 };
  const freeze = { kind: 'freezeSelected', field, from: 'exile', rounds: 1 };
  const attach = { kind: 'attachMaterial', field, hostField: field, from: 'grave', maxTier: 3 };
  const bounce = { kind: 'bounceHand', field };
  const reorder = { kind: 'reorderTop', n: 5 };
  const draw = { kind: 'draw', n: 1 };
  const excavate = { kind: 'excavate', field, n: 5, pick: 1, to: 'hand' };
  const funds = { funds: 1 };
  const discard = { discard: 1, filter: { field } };
  const sacrifice = { sacrifice: 1, filter: { field } };
  const counter = (key, n) => ({ kind: 'addCounter', key, n });
  const sequence = (...steps) => ({ kind: 'sequence', steps });
  const optional = (op) => ({ op, optional: true });
  const lock = (minTier = null, scope = 'after') => ({ scope, fields: [field], minTier });
  const activated = (n) => ({ distinctActivated: { field, n } });
  const alchemy = (n) => ({ distinct: { zone: 'grave', field, kind: 'SPELL', n } });
  const buff = (stat, pct) => ({ kind: 'snapshotBuff', field, stat, pct });
  const card = (op, cost = null, extra = {}, second = null) => {
    const limit = { scope: 'cardName', per: 'turn', n: 1, ...(second ? { sharedGroup: 'turn_shared' } : {}) };
    const base = { phase: 'prep', trigger: 'onActivate', condition: null, limit };
    const id = rec.id.replace(':', '.');
    const list = [{ ...base, id: id + '_1', regions: ['hand'], cost, op, ...extra }];
    if (second) list.push({ ...base, id: id + '_2', regions: ['grave'], cost: { banishSelf: true }, op: second });
    return list;
  };
  switch (rec.id.slice('duelx:spell_'.length)) {
    case 'iberiaShip_1': return card(search(6));
    case 'iberiaShip_2': return card({ ...search(6), cardType: 'SPELL', excludeSameName: true },
      { discard: 1, filter: { field, cardType: 'chess' } });
    case 'iberiaShip_3': return card({ kind: 'choose', branches: [
      { op: summon() }, { condition: alchemy(3), op: { kind: 'summonHand', nativeAlchemist: true } },
    ] }, funds, { condition: alchemy(2), lock: lock(4) },
    { kind: 'boostZone', nativeAlchemist: true, extra: true, copyRatio: 0.7 });
    case 'ursusShip_2': return card({ kind: 'recover', cardType: 'chess', sacrificedFor: field });
    case 'ursusShip_3': return card({ ...summon(6), tierRelation: 'next' }, { ...sacrifice, ...funds },
      { lock: lock(null, 'fullRound') }, { kind: 'discountSummon', field, n: 1 });
    case 'lethaniaShip_2': return card({ ...summon(), unused: true }, funds, { condition: activated(1), lock: lock(4) });
    case 'lethaniaShip_3': return card({ kind: 'choose', branches: [
      { condition: activated(2), op: search(2) },
      { condition: activated(3), op: { kind: 'recover', field } },
      { condition: activated(4), cost: funds, lock: lock(4, 'fullRound'), op: summon(6) },
    ] }, null, {}, { kind: 'recover', field, cardType: 'chess', unused: true });
    case 'victoriaShip_2': return card({ kind: 'recover', cardType: 'EQUIP', allowExile: true });
    case 'victoriaShip_3': return card(sequence({ kind: 'transferEquip', field }, optional(summon())), funds, {},
      { kind: 'recover', cardType: 'EQUIP' });
    case 'sargonShip_1':
    case 'preciShip_1': return card(excavate);
    case 'sargonShip_2': return card({ ...excavate, n: 3, to: 'board', maxTier: 3, cardType: 'chess' },
      { graveCost: { action: 'recycle', field } });
    case 'sargonShip_4': return card(sequence(reorder, optional(summon(2))), funds,
      { condition: { boardFieldAtLeast: { field, n: 1 } } }, reorder);
    case 'siracusaShip_2': return card(recover);
    case 'siracusaShip_4': return card(sequence(bounce, optional({ ...summon(6), tierRelation: 'bounced' })), null, {}, bounce);
    case 'lateranoShip_1':
    case 'yanShip_1': return card(sequence(search(), optional(counter(field === 'yanShip' ? 'yan' : 'ammo', 1))));
    case 'lateranoShip_2': return card(revive, { counter: { key: 'ammo', n: 2 } });
    case 'yanShip_2': return card(revive, { counter: { key: 'yan', n: 3 } });
    case 'lateranoShip_4': return card(counter('ammo', 3), discard, {}, counter('ammo', 1));
    case 'yanShip_3': return card(counter('yan', 3), discard, { lock: lock() }, counter('yan', 1));
    case 'egirShip_1': return card(sequence(search(), optional({ kind: 'attachMaterial', field, hostField: field, from: 'hand' })));
    case 'egirShip_2': return card(attach);
    case 'egirShip_4': return card(summon(), { detach: 1 }, { lock: lock() }, attach);
    case 'skillfulShip_1': return card(search(), discard);
    case 'skillfulShip_2': return card(draw, { graveCost: { action: 'banish', field } });
    case 'skillfulShip_3': return card({ kind: 'handBottom' });
    case 'preciShip_2': return card({ kind: 'recover', field, to: 'top' });
    case 'preciShip_3': return card(sequence(reorder, draw));
    case 'steadShip_2':
    case 'kazimierzShip_2': return card(revive, { funds: 2 });
    case 'steadShip_3': return card(buff('defPct', 0.25));
    case 'arcaneShip_2': return card({ kind: 'recover', field, cardType: 'SPELL' });
    case 'arcaneShip_3': return card(buff('artsPct', 0.2), { graveCost: { action: 'banish', cardType: 'SPELL' } });
    case 'swiftShip_1': return card(search(2));
    case 'swiftShip_2': return card(summon(), funds, { condition: { normalSummonedThisRound: field }, lock: lock() });
    case 'swiftShip_3': return card(bounce);
    case 'raidShip_2': return card({ ...summon(6), tierRelation: 'atMostNext' }, sacrifice, { lock: lock(4) });
    case 'raidShip_4': return card(buff('atkPct', 0.25), discard);
    case 'kazimierzShip_1': return card({ kind: 'sendDeckToGrave', field, cardType: 'chess' });
    case 'kazimierzShip_4': return card({ ...draw, n: 2 }, { graveCost: { action: 'recycle', field, cardType: 'chess' } },
      {}, { kind: 'mill', n: 2 });
    case 'kjeragShip_1': return card({ ...freeze, from: 'deck', rounds: 2 });
    case 'kjeragShip_2': return card(freeze);
    case 'kjeragShip_4': return card(summon(4), funds, { condition: { thawedThisRound: field } }, freeze);
    case 'ursusShip_1':
    case 'lethaniaShip_1':
    case 'victoriaShip_1':
    case 'siracusaShip_1':
    case 'steadShip_1':
    case 'arcaneShip_1':
    case 'raidShip_1': return card(search());
    default: throw new TypeError('Unknown field spell ' + rec.id);
  }
}

export function spellFixture(items) {
  const out = { ...items };
  for (const rec of Object.values(items)) {
    if (!rec.id.startsWith('duelx:')) continue;
    if (rec.spellType === 'FIELD' || /^duelx:trap_.*_[56]$|^duelx:staple_(9|1[0-6])$/.test(rec.id)) {
      delete out[rec.id];
      continue;
    }
    let list;
    if (rec.staple) list = [STAPLE_EFFECT_SPECS[rec.id]];
    else if (rec.itemType === 'TRAP') {
      const op = FIELD_TRAPS[rec.field];
      const trigger = op.kind === 'trapLethal' ? 'onBeforeLethalDamage' : op.kind === 'exitZone' ? 'onExitWarning' : 'onBeforeLeak';
      list = [{
        id: 'duelx.trap_' + rec.field + '_leak', phase: 'combat', trigger, cost: { funds: 2 },
        condition: null, op, limit: { scope: 'cardName', per: 'turn', n: 1 },
      }];
    } else list = fieldSpellEffects(rec);
    const effects = list.map((ef) => validateDuelEffect(ef));
    out[rec.id] = { ...rec, desc: '', descRaw: '', effects, effect: effects[0], effectId: effects[0].id };
  }
  return out;
}
