import { isCoreField } from '../../duelx/fields.js';
import { deriveSeed } from '../../sim/rng.js';
import { DUEL_RULES } from '../../../shared/duel-rules.js';
import { FIELD, tileKey } from '../board.js';
import { ERR } from '../../../shared/constants.js';
import { OK, fail } from './common.js';

function diverse(groups, n, used = []) {
  if (used.length === n) return true;
  for (let i = 0; i <= groups.length - (n - used.length); i++) {
    for (const f of groups[i]) if (!used.includes(f) && diverse(groups.slice(i + 1), n, [...used, f])) return true;
  }
  return false;
}

const yan = 'yanShip', sea = 'egirShip', knight = 'kazimierzShip', music = 'lethaniaShip';
const ref = ({ id, uid, kind }) => ({ id, uid, kind });
const combos = (list, n) => {
  if (!n) return [[]];
  const out = [];
  for (let i = 0; i <= list.length - n; i++) {
    if (i && list[i] === list[i - 1]) continue;
    for (const rest of combos(list.slice(i + 1), n - 1)) out.push([list[i], ...rest]);
  }
  return out;
};

export class PlayerOperatorCards {
  castOperator(loc, ef, msg) {
    const p = loc.piece;
    if (this._duelUsed(p, ef) >= ef.limit.n) return fail(ERR.RATE);
    if (this.funds < ef.cost?.funds) return fail(ERR.NO_FUNDS);
    const plan = this.operatorPlans(p, ef).find((x) => x.view.choiceId === msg.choiceId);
    if (!plan || (plan.view.tiles && !plan.view.tiles.some((t) => t.row === msg.row && t.col === msg.col))) return fail(ERR.BAD_TARGET);
    const { order } = msg;
    if (plan.view.orderIds && (!Array.isArray(order) || order.length !== plan.view.orderIds.length ||
      new Set(order).size !== order.length || !order.every((i) => Number.isInteger(i) && i >= 0 && i < order.length))) return fail(ERR.BAD_TARGET);
    if (plan.view.notes) {
      const note = msg.tiles?.[0];
      if (!note || (note.row === msg.row && note.col === msg.col) ||
        !plan.view.notes.some((t) => t.row === note.row && t.col === note.col)) return fail(ERR.BAD_TARGET);
    }
    this._duelBook(p, ef);
    if (ef.op.key === 'silence') {
      this.round.support.silenced.add(p.uid);
    }
    this._duelPayCost(ef, p, msg);
    plan.run(msg);
    this._recordDuelActivation(p, ef);
    this._logDuelTrigger(p, ef);
    this.recompute();
    this.dirty();
    return OK;
  }

  operatorSnapshot(p, buffs, shields) {
    const s = this.round.support;
    const material = p.materials?.length ?? 0;
    const stacks = p.personalCounters?.veteran || 0;
    const flags = [...(s.armed.get(p.uid) ?? [])];
    const add = (stat, n) => { if (n) buffs[stat] = (buffs[stat] || 0) + n; };
    if (s.personalShield.has(p.uid)) shields.push({ key: 'operator', ratio: s.personalShield.get(p.uid) });
    for (const ef of this._duelEffectsOf(p)) {
      if (ef.op.kind !== 'operatorCard' || !ef.limit.passive || !this._duelRegistered(ef)) continue;
      switch (ef.op.key) {
        case 'winterAtk': add('atkPct', 0.17); break;
        case 'still': if (!s.moved.has(p.uid) && !p.items.length) add('defPct', 0.33); break;
        case 'exileCold': if (new Set(this.exileEntries().map((x) => x.id)).size >= 3) flags.push('exileCold'); break;
        case 'icePair': if (new Set(this._ice().map((x) => x.id)).size >= 2) flags.push('icePair'); break;
        case 'threeFields': if (diverse(this.round.duelSpecialSummons.map((x) => x.bonds), 3)) flags.push('threeFields'); break;
        case 'spellAura': if (s.magic.size >= 2) flags.push('spellAura'); break;
        case 'farBlast': if (this.round.excavatedNames.size >= 5) flags.push('farBlast'); break;
        case 'gearSp': if (this._distinctBoardEquipment() >= 3) flags.push('gearSp'); break;
        case 'wolfDef': add('defPct', stacks * 0.07); break;
        case 'wolfSpeed': add('aspd', 23); break;
        case 'buriedSand': case 'twoSand': break;
        case 'def': add('defPct', stacks * 0.06); break;
        case 'hp': add('hpPct', stacks * 0.06); break;
        case 'arts': add('artsPct', stacks * 0.07); break;
        case 'atk': add('atkPct', stacks * 0.06); break;
        case 'speed': add('aspd', stacks * 6); break;
        case 'materialHp': add('hpPct', material * 0.09); break;
        case 'materialAtk': if (material) add('atkPct', 0.18); break;
        case 'chorusShield': if (s.chorus) shields.push({ key: 'chorus', ratio: 0.1 }); break;
        case 'tokenDef': add('defPct', (this.boardTokenCount() + s.notes.length + Number(!!s.chorus)) * 0.09); break;
        case 'noteArts': add('artsPct', s.notes.length * 0.09); break;
        default: flags.push(ef.op.key);
      }
    }
    return flags;
  }

  operatorPlans(p, ef) {
    const out = [];
    if (ef.limit.passive || this._duelUsed(p, ef) >= ef.limit.n || this.funds < ef.cost?.funds) return out;
    const r = this.round, s = r.support;
    const { key, event, yan: price } = ef.op;
    const hosts = this._hosts();
    const hand = this.hand.filter((v) => v && v.kind !== 'token' && v.uid !== p.uid);
    const grave = this.graveEntries();
    const rows = grave.filter((v) => !v.revived && v.uid !== p.uid);
    const self = grave[p.zoneIdx];
    const has = (x, f) => this._duelBondsOf(x).includes(f);
    const op = (x, f, max = 6) => x.kind === 'chess' && (!f || has(x, f)) && this.gd.tierOf(x.id) <= max;
    const card = (id) => ({ id, kind: this.gd.chess(id) ? 'chess' : 'item' });
    const deck = [...new Set(this.deck)].sort().map(card);
    const normal = (x, f) => has(x, f) && this.gd.item(x.id)?.effect?.op.kind === 'normalSpell';
    const trap = (x, f) => has(x, f) && this.gd.item(x.id)?.itemType === 'TRAP';
    const distinct = (field) => this._distinctGrave({ field, kind: 'operator' });
    const triggered = { n: s.normal.has(p.uid), s: r.specialUids.has(p.uid), a: s.normal.has(p.uid) || r.specialUids.has(p.uid),
      x: s.replaced.has(p.uid), r: s.start.has(p.uid), e: s.sent.has(p.uid), d: s.detached.has(p.uid) };
    if (triggered[event] === false || (key === 'silence' && s.silenced.has(p.uid))) return out;
    const offer = (targets, run, extra = {}) => {
      const view = { targets: targets.map(ref), ...extra };
      const salt = JSON.stringify([this.m.round, p.uid, p.zoneIdx, ef.id, view]);
      view.choiceId = deriveSeed(0, salt).toString(36) + '_' + deriveSeed(1, salt).toString(36);
      out.push({ view, run });
    };
    const take = (x) => grave.splice(grave.indexOf(x), 1);
    const banish = (x) => { take(x); this._exileEntry(x, 'cost'); };
    const recover = (x) => { take(x); this._gainDrawnCard(x.id, false); };
    const search = (x) => this._supportSearch(this.deck.indexOf(x.id));
    const arm = (flag, host = p) => s.armed.set(host.uid, [...(s.armed.get(host.uid) ?? []), flag]);
    const shield = (host, ratio) => s.personalShield.set(host.uid, (s.personalShield.get(host.uid) || 0) + ratio);
    const lock = (field) => this._installDuelLock({ lock: { scope: 'after', minTier: 4, fields: [field] } });
    const grow = () => {
      const counters = p.personalCounters ??= {};
      counters.veteran = (counters.veteran || 0) + 1;
    };
    const room = (p.personalCounters?.veteran || 0) < 5;
    const tiles = (x) => {
      const places = [];
      for (let row = FIELD.r0; row <= FIELD.r1; row++) for (let col = FIELD.c0; col <= FIELD.c1; col++) {
        if (!this.board.has(tileKey(row, col)) && this._legal(x, row, col)) places.push({ row, col });
      }
      return places;
    };
    const summon = (x, refs, pay, after = () => {}, from = 'hand') => {
      if (this.deployCount >= this.deployCap || !this.duelSpecialAllowed(x.id, from) ||
        (from === 'grave' ? !this.canReviveChess() : r.noSpecialUids?.has(x.uid))) return;
      const places = tiles(x);
      if (places.length) offer(refs, (msg) => {
        pay();
        if (from === 'grave') this._duelOpRevive({}, { ...msg, graveIdx: grave.indexOf(x) });
        else this._moveChessToBoard(this.find(x.uid), msg.row, msg.col, 'RIGHT', { countSummon: false });
        after();
      }, { tiles: places });
    };
    const detach = (h, list) => this._detachPlan(p, { hostUid: h.uid, materialIndices: list.map((x) => h.materials.indexOf(x)) }, list.length)();
    const draw = () => this.drawOne();
    const canDraw = this.deck.length || grave.length;
    const noop = () => {};
    const enter = (x, h, from, replace, after = noop) => {
      if (replace && r.noSpecialUids?.has(x.uid)) return;
      const run = this._movement({ op: { kind: replace ? 'replaceHost' : 'attachMaterial', from } }, p,
        { hostUid: h.uid, ...(from === 'deck' ? { deckIdx: this.deck.indexOf(x.id) } : from === 'grave' ? { graveIdx: grave.indexOf(x) } : { sourceUid: x.uid }) });
      if (run) offer([x === p ? h : x], () => {
        run();
        if (from === 'deck') {
          this.deckSeq = (this.deckSeq || 0) + 1;
          this.deck = this.deckRng('attach', this.deckSeq).shuffle(this.deck);
        }
        after();
      });
    };
    const payments = price ? combos(this._defenseCards().flatMap((x) => Array(x.personalCounters?.yan || 0).fill(x)), price) : [[]];
    for (const paid of payments) {
      const pay = () => {
        for (const x of paid) x.personalCounters.yan--;
        if (price >= 3) this.gearEvent('paid', true, p);
      };
      if (['self', 'equipSelf', 'blaze', 'blaze2', 'lockedSelf'].includes(key)) summon(p, paid, pay, () => {
        if (key === 'equipSelf' && hosts.some((x) => x.items?.length)) this.addFunds(1, { reason: 'duelx' });
        if (key === 'lockedSelf') lock(yan);
      });
      if (key === 'revive') summon(self, paid, pay, noop, 'grave');
      if (key === 'deployLow') for (const x of hand.filter((v) => op(v, yan, 3))) summon(x, [...paid, x], pay);
      if (key === 'grow' && room) offer(paid, () => { pay(); grow(); });
      if (key === 'funds') offer(paid, () => { pay(); this.addFunds(2, { reason: 'duelx' }); });
      if (key === 'draw' && canDraw) offer(paid, () => { pay(); draw(); });
      if (key === 'recoverYan') for (const x of rows.filter((v) => has(v, yan))) offer([...paid, x], () => { pay(); recover(x); });
      if (key === 'searchLow' || key === 'searchAny') for (const x of deck) {
        if (key === 'searchLow' ? op(x, yan, 3) : has(x, yan) && x.id !== p.id) offer([...paid, x], () => { pay(); search(x); });
      }
    }
    if (key === 'blaze' || key === 'blaze2') {
      const items = key === 'blaze' ? hand.filter((x) => this.gd.item(x.id)?.itemType === 'EQUIP') : hosts.flatMap((h) => h.items ?? []);
      for (const list of combos(items, key === 'blaze' ? 1 : 2)) summon(p, list, () => {
        for (const x of list) {
          const h = hosts.find((v) => v.items?.includes(x));
          if (h) h.items.splice(h.items.indexOf(x), 1);
          else this._detach(this.find(x.uid));
          this.toGrave(x, 'cost');
        }
      });
    }
    if (this._yanRoom()) {
      if (['yan1', 'yan2', 'allyYan'].includes(key)) offer([], () => this._placeYan(p, key === 'yan2' ? 2 : 1));
      if (key === 'discardYan') for (const x of hand.filter((v) => has(v, yan))) offer([x], () => {
        this._detach(this.find(x.uid));
        this.toGrave(x, 'cost');
        this._placeYan(p, 2);
      });
      if (key === 'bottomYan') for (const x of rows.filter((v) => has(v, yan) && ['SPELL', 'EQUIP'].includes(this.gd.item(v.id)?.itemType))) {
        offer([x], () => { take(x); this.deck.push(x.id); this._placeYan(p, 2); });
      }
      if (['exileYan', 'exileYan2', 'targetYan', 'streetYan'].includes(key)) for (const x of this._defenseCards()) {
        if (!has(x, yan) || this.duelTraps.some((t) => t.piece === x && !t.revealed)) continue;
        if (key === 'streetYan' && x.id !== 'duelx:spell_yanShip_7') continue;
        offer([x], () => {
          if (key !== 'targetYan') banish(self);
          this._placeYan(x, key === 'exileYan2' ? 2 : 1);
        });
      }
    }
    if (key === 'extra' && !r.extraNormalGranted) offer([], () =>
      this._duelApplyOp({ op: { kind: 'grantExtraNormal', maxTier: 3, allowedFields: [yan, 'victoriaShip'] } }, p, {}));
    if (key === 'searchMagic') for (const x of deck.filter((v) => normal(v, yan))) offer([x], () => search(x));
    if (key === 'street') {
      const street = (v) => v.id === 'duelx:spell_yanShip_7';
      for (const x of deck.filter(street)) offer([x], () => search(x));
      for (const x of rows.filter(street)) offer([x], () => recover(x));
    }
    if (key === 'bounceYan' || key === 'lawBounce') for (const h of hosts) {
      if (h !== p && (key === 'bounceYan' ? has(h, yan) || has(h, 'victoriaShip') : has(h, 'siracusaShip'))) {
        offer([h], () => this.bounceHand(h.uid));
      }
    }
    if (key === 'attachDeck') for (const x of deck.filter((v) => op(v, sea, 2))) enter(x, p, 'deck', false);
    if (key === 'attachGrave') for (const x of rows.filter((v) => op(v) && v.id !== p.id)) enter(x, p, 'grave', false);
    if (key === 'attachSlow') for (const x of hand.filter((v) => op(v))) enter(x, p, 'hand', false, () => arm('slow'));
    if (key === 'attachSelf') for (const h of hosts.filter((v) => has(v, sea))) enter(p, h, 'hand', false, () => this.gearBoost(h, 'atkPct', 0.11));
    if (key === 'detachShield') {
      const h = s.detached.get(p.uid);
      if (hosts.includes(h)) offer([h], () => shield(h, 0.22));
    }
    if (key === 'detachSearch') for (const m of p.materials ?? []) for (const x of deck.filter((v) => normal(v, sea))) {
      offer([m, x], () => { detach(p, [m]); search(x); });
    }
    if (key === 'burst') for (const pair of combos(p.materials ?? [], 2)) offer(pair, () => { detach(p, pair); arm('burst'); });
    if (key.startsWith('replace')) for (const h of hosts) {
      if (key === 'replaceLow' && op(h, sea, 3)) enter(p, h, 'hand', true);
      if (key === 'replaceLock' && has(h, sea) && h.materials?.length) enter(p, h, 'hand', true, () => lock(sea));
      if (key === 'replaceTwo' && h.materials?.length >= 2) enter(p, h, 'hand', true);
    }
    if (key === 'threeSelf' && hosts.reduce((n, h) => n + (h.materials?.length || 0), 0) >= 3) summon(p, [], noop);
    if (key === 'relay') for (const h of hosts) for (const m of h.materials ?? []) for (const next of h.materials) {
      if (m === next) continue;
      for (const x of hand.filter((v) => op(v, sea, 4))) summon(x, [h, m, next, x], () => detach(h, [m]), () => {
        h.materials.splice(h.materials.indexOf(next), 1);
        (x.materials ??= []).push(next);
      });
    }
    if (key === 'millLow') for (const x of deck.filter((v) => op(v, knight, 3))) offer([x], () =>
      this._resolveDeckChoice({ kind: 'sendDeckToGrave' }, p, { deckIdx: this.deck.indexOf(x.id) }));
    if (key === 'knightShield') for (const h of hosts.filter((v) => has(v, knight))) offer([h], () => shield(h, 0.17));
    if (key === 'knightSelf' && s.knightHand.has(p.uid)) summon(p, [], noop);
    if (key === 'millExile' || key === 'millAtk' || key === 'millGrow') {
      const count = key === 'millAtk' ? 3 : 2;
      if (this.deck.length >= count) offer([], () => {
        if (key === 'millExile') banish(self);
        const n = this.deck.slice(0, count).filter((id) => has(card(id), knight)).length;
        this.millDeck(count);
        if (key === 'millAtk') this.gearBoost(p, 'atkPct', 0.07 * n);
        if (key === 'millGrow' && n && room) grow();
        if (key === 'millExile' && n) this.addFunds(1, { reason: 'duelx' });
      });
    }
    if (key === 'brightRevive') for (const x of rows.filter((v) => op(v, knight, 3))) summon(x, [x], () => banish(self), noop, 'grave');
    if (key === 'brightReturn') for (const x of this.exileEntries().filter((v) => op(v, knight))) offer([x], () => {
      this.exileEntries().splice(this.exileEntries().indexOf(x), 1);
      this._graveEntry(x, 'effect');
    });
    if (key === 'twoGrow' && room && s.secondKnight.has(p.uid)) offer([], grow);
    if (key === 'range') for (const x of rows.filter((v) => has(v, knight))) offer([x], () => { banish(x); arm('range'); });
    if (key === 'searchTrap') for (const x of deck.filter((v) => trap(v, knight))) offer([x], () => search(x));
    if (key === 'knightRevive') summon(self, [], noop, () => lock(knight), 'grave');
    if (key === 'fiveSelf' && distinct(knight) >= 5) summon(p, [], noop);
    if (key === 'thawSelf' && p.thawRound === this.m.round && p.actualRounds >= 2) summon(p, [], noop);
    if (key === 'twoBanish' && room) for (const pair of combos(rows.filter((x) => op(x)), 2)) {
      if (pair[0].id !== pair[1].id) offer(pair, () => { pair.forEach(banish); grow(); });
    }
    const notes = s.notes;
    const removeNote = (t) => notes.splice(notes.indexOf(t), 1);
    if ((key === 'note' || (key === 'returnNote' && r.returnedUids.has(p.uid)) ||
      (key === 'noteTwo' && new Set(hosts.filter((x) => has(x, music)).map((x) => x.id)).size >= 2)) && this.canSummonToken()) {
      const places = tiles({ kind: 'token', id: 'enemy_9025_aclts' });
      if (places.length) offer([], ({ row, col }) => {
        const t = { row, col };
        notes.push(t);
        this.gearEvent('note', t);
        this.supportEvent(music, 'note');
      }, { tiles: places });
    }
    if (key === 'digSelf' && s.digHand.has(p.uid)) summon(p, [], noop);
    if (key === 'noteDig') for (const [i, t] of notes.entries()) {
      const top = this.deck.slice(0, 3);
      top.forEach((id, j) => {
        if (this.gd.chess(id)?.profession === 'CASTER' || op(card(id), 'sargonShip')) offer([card(id)], () => {
          removeNote(t);
          this._resolveDeckChoice({ kind: 'excavate', n: 3, to: 'hand' }, p, { pickIndices: [j] });
        }, { top, index: j, noteIndex: i });
      });
    }
    if (key === 'noteDraw' && this.deck.length) for (const [i, t] of notes.entries()) {
      offer([], () => {
        removeNote(t);
        draw();
        s.bottom = p;
      }, { noteIndex: i });
    }
    if (key === 'chorus' && !s.chorus) for (const a of notes) for (const b of notes) if (a !== b) {
      for (const x of deck.filter((v) => trap(v, music))) offer([x], () => {
        removeNote(a);
        removeNote(b);
        s.chorus = true;
        s.chorusTile = a;
        search(x);
      }, { noteIndex: notes.indexOf(a), other: notes.indexOf(b) });
    }
    if (key === 'noteHeal' && notes.length) offer([], () => {
      for (const t of notes) t.healing = true;
    });
    if (key === 'chorusSelf' && s.chorus && distinct(null) >= 3) summon(p, [], noop);

    const vic = 'victoriaShip', sand = 'sargonShip', wolf = 'siracusaShip';
    const equip = (x) => this.gd.item(x.id)?.itemType === 'EQUIP';
    const discard = (x) => { this._detach(this.find(x.uid)); this.toGrave(x, 'cost'); };
    const send = (x, to) => {
      this._detach(this.find(x.uid));
      if (x.kind === 'item') this.releaseItemStock(x);
      else this.returnCopies(x);
      if (to === 'exile') this._exileEntry(x, 'cost');
      else if (to === 'top') this.deck.unshift(x.id);
      else this.deck.push(x.id);
    };
    const cash = () => this.addFunds(1, { reason: 'duelx' });
    const other = hosts.filter((h) => h.uid !== p.uid);
    const gearCount = this._distinctBoardEquipment();
    const wear = (x, h, from, after = noop) => {
      const args = from === 'deck' ? { deckIdx: this.deck.indexOf(x.id) } : from === 'grave' ? { graveIdx: grave.indexOf(x) } : { equipUid: x.uid };
      const move = this._movement({ op: { kind: from === 'board' ? 'transferEquip' : 'equipFrom', from, restrictDeckEquipThisRound: true } },
        p, { targetUid: h.uid, ...args });
      if (move) offer([x, h], () => {
        move();
        if (from === 'deck') this.deck = this.deckRng('support', this.deckSeq = (this.deckSeq || 0) + 1).shuffle(this.deck);
        after();
      });
    };
    if (key === 'searchGear') for (const x of deck.filter((v) => equip(v) && has(v, vic))) offer([x], () => search(x));
    if (key === 'wearWeaken') for (const x of hand.filter(equip)) wear(x, p, 'hand', () => arm('weaken'));
    if (key === 'recoverDiscard') for (const x of rows.filter(equip)) offer([x], () => {
      recover(x);
      if (this.hand.some((v) => v && v.kind !== 'token')) s.discard = p.uid;
    });
    if ((key === 'armedSelf' && gearCount) || (key === 'twoGear' && gearCount >= 2)) summon(p, [], noop);
    if (key === 'freezeGear' && this._ice().length < DUEL_RULES.freezeCap) for (const x of rows.filter(equip)) offer([x], () => {
      take(x);
      this._freeze(this.newPiece('item', x.id), 'grave', 2, 'harold');
    });
    if (key === 'cycleGear') for (const x of hand.filter(equip)) offer([x], () => {
      send(x, 'bottom'); draw(); if (has(x, vic)) cash();
    });
    if (key === 'speedTransfer') for (const x of p.items) for (const h of other) wear(x, h, 'board', () => {
      for (const u of [p, h]) this.gearBoost(u, 'aspd', 11);
    });
    if (key === 'showGear') for (const [a, b] of combos(hand.filter(equip), 2)) if (a.id !== b.id) {
      for (const x of deck.filter((v) => normal(v, vic))) offer([a, b, x], () => search(x));
    }
    if (key === 'graveGear') for (const x of rows.filter(equip)) for (const h of other) wear(x, h, 'grave');
    if (key === 'liftGear') for (const x of p.items) for (const h of hosts.filter((v) => has(v, vic))) offer([x, h], () => {
      this._detach(this.find(x.uid)); this.stow(x, { allowTemp: true }); this.gearBoost(h, 'atkPct', 0.17);
    });
    if (key === 'discardGear') for (const x of hand.filter(equip)) summon(p, [x], () => discard(x), () => shield(p, 0.28));
    if (key === 'armedPermit' && p.items.length && !r.extraNormalGranted) offer([], () =>
      this._duelApplyOp({ op: { kind: 'grantExtraNormal', maxTier: 3, allowedFields: [vic] } }, p, {}));
    if (key === 'deckGear') for (const h of hosts.filter((v) => has(v, vic))) for (const x of deck.filter(equip)) {
      wear(x, h, 'deck', () => this._installDuelLock({ lock: { scope: 'after', minTier: 4, fields: [vic, yan] } }));
    }
    if (key === 'gearCannon') for (const x of p.items) offer([x], () => { discard(x); arm(key); });
    if (key === 'gearHeal') for (const pair of combos(rows.filter(equip), 2)) if (pair[0].id !== pair[1].id) {
      offer(pair, ({ order }) => {
        for (const i of order) { take(pair[i]); this.deck.push(pair[i].id); }
        arm(key);
      }, { bottomOrder: true, orderIds: pair.map((x) => x.id) });
    }
    if (key === 'transferSearch' && s.transfer.has(p.uid)) for (const x of deck.filter(equip)) {
      if (x.id !== s.transfer.get(p.uid)) offer([x], () => search(x));
    }
    if ((key === 'gearRush' && gearCount >= 3) || key === 'farStun' || key === 'silence') offer([], () => arm(key));
    if (['seeTwo', 'seeFour', 'seeFive'].includes(key) && this.deck.length) {
      const top = this.deck.slice(0, { seeTwo: 2, seeFour: 4, seeFive: 5 }[key]);
      const reorder = ({ order }) => this._resolveDeckChoice({ kind: 'reorderTop', n: top.length }, p, { order });
      offer([], reorder, { orderIds: top });
      if (key === 'seeTwo' && top.length === 2 && top.every((id) => this.gd.chess(id))) {
        offer(top.map(card), (msg) => { cash(); reorder(msg); }, { orderIds: top });
      }
      if (key === 'seeFour') top.forEach((id, i) => {
        const rest = top.filter((_, j) => j !== i);
        offer([card(id)], ({ order }) => {
          this.deck.splice(0, top.length, ...order.map((j) => rest[j]));
          this.deck.push(id); s.deckBottom = true;
        }, { orderIds: rest, index: i });
      });
    }
    if (key === 'cycleHigh' && !p.items.length) for (const x of hand.filter((v) => this.gd.chess(v.id)?.position === 'RANGED')) {
      offer([x], () => { send(p, 'bottom'); draw(); });
    }
    if (key === 'firstGain') for (const x of [...hand, ...hosts].filter((v) => v.uid === s.firstGain && v.uid !== p.uid)) offer([x], () => {
      if (hosts.includes(x)) this.gearBoost(x, 'aspd', 17);
      else s.gainSpeed = x.uid;
    });
    if (key === 'showTrap') for (const x of hand.filter((v) => this.gd.item(v.id)?.itemType === 'TRAP')) offer([x], () => arm('firstStrong'));
    if (key === 'recoverTrap') {
      const traps = rows.filter((v) => this.gd.item(v.id)?.itemType === 'TRAP');
      if (new Set(traps.map((x) => x.id)).size >= 2) for (const x of traps) offer([x], () => { recover(x); s.blocked.add(x.id); });
    }

    const dig = (n, filter, board, after, refs = [], before = noop, source = this.deck) => {
      const top = source.slice(0, n);
      if (!top.length) return;
      const eligible = top.map((id, i) => ({ ...card(id), i })).filter(filter);
      const choices = eligible.map((x) => [x]);
      if (key === 'doubleDig') choices.push(...combos(eligible, 2).filter(([a, b]) => a.id !== b.id));
      let possible = false;
      for (const list of choices) {
        const places = board ? tiles(list[0]) : null;
        if (board && (!places.length || this.deployCount >= this.deployCap || !this.duelSpecialAllowed(list[0].id, 'deck'))) continue;
        possible = true;
        offer([...refs, ...list], (msg) => {
          before();
          this._resolveDeckChoice({ kind: 'excavate', n, to: board ? 'board' : 'hand' }, p,
            { pickIndices: list.map((x) => x.i), row: msg.row, col: msg.col });
          after(true);
        }, { top, index: list[0].i, ...(board ? { tiles: places } : {}) });
      }
      if (!possible) offer(refs, () => {
        before();
        this._resolveDeckChoice({ kind: 'excavate', n, to: 'hand' }, p, { pickIndices: [] });
        after(false);
      }, { top });
    };
    if (key === 'digLow') dig(4, (x) => op(x, sand, 3), false, noop);
    if (key === 'topSelf' && !p.items.length) for (const x of hand.filter((v) => has(v, sand))) offer([x], () => { send(p, 'top'); cash(); });
    if (key === 'digRecycle' && s.selected.has(p.uid)) for (const x of rows.filter((v) => normal(v, sand))) {
      offer([x], () => { take(x); this.deck.push(x.id); draw(); });
    }
    if (key === 'digTwo') dig(3, (x) => op(x, null, 2), true, () =>
      this._installDuelLock({ lock: { scope: 'after', fields: [sand, music] } }));
    if (key === 'topShield') for (const x of rows.filter((v) => has(v, sand))) offer([x], () => {
      take(x); this.deck.unshift(x.id); s.frontShield = true;
    });
    if (key === 'digSupport') dig(5, (x) => ['FIELD', 'CONTINUOUS'].includes(this.gd.item(x.id)?.spellType), false, (ok) => { if (ok) s.sand++; });
    if (key === 'topSummon') for (const x of hand.filter((v) => op(v, sand) && !v.items.length)) summon(p, [x], () => send(x, 'top'));
    if (key === 'sandStrike' && r.excavatedNames.size >= 3) offer([], () => arm(key));
    if (key === 'digThree') dig(4, (x) => op(x, sand, 3), true, (ok) => { if (ok) this.gearBoost(p, 'atkPct', 0.17); });
    if (key === 'digTrap' && s.picks >= 2) for (const x of deck.filter((v) => trap(v, sand))) offer([x], () => search(x));
    if (key === 'bottomSpeed' && s.deckBottom) offer([], () => this.gearBoost(p, 'aspd', 13));
    if (key === 'recycleDig') for (const pair of combos(rows.filter((v) => has(v, sand)), 2)) if (pair[0].id !== pair[1].id) {
      dig(3, (x) => op(x) || equip(x), false, noop, pair, () => {
        for (const x of pair) { take(x); this.deck.push(x.id); }
      }, [...this.deck, ...pair.map((x) => x.id)]);
    }
    if (key === 'desertSelf' && this.duelExcavatedRounds.size >= 3) summon(p, [], noop);
    if (key === 'doubleDig') dig(6, (x) => has(x, sand), false, () => lock(sand));
    if (key === 'wolfSearch') for (const x of deck.filter((v) => normal(v, wolf))) offer([x], () => search(x));
    if ((key === 'wolfSelf' && r.effectBounceNames.size) || (key === 'returnSelf' && r.returnedUids.has(p.uid)) ||
      (key === 'wolfTwo' && r.effectBounceNames.size >= 2)) summon(p, [], noop);
    if (key === 'wolfDig' && r.returnedUids.has(p.uid)) dig(3, (x) => has(x, wolf), false, noop);
    if (key === 'wolfDraw' && canDraw) for (const h of other.filter((v) => has(v, wolf) && !v.fromRevive)) {
      offer([h], () => { this.bounceHand(h.uid, 'cost'); draw(); });
    }
    if (key === 'away') for (const h of other.filter((v) => has(v, wolf) && !v.fromRevive)) offer([h], () => {
      const pos = this.find(h.uid).key;
      this.board.delete(pos);
      this._clearGrowth(h);
      this._releaseMaterials(h, 'effect');
      this.removeTokensOf(h.uid);
      s.away.set(pos, h);
    });
    if (key === 'returnOther') for (const h of hosts) summon(p, [h], noop, () => this.bounceHand(h.uid));
    if (key === 'wolfCall') {
      const tokenId = 'enemy_9025_aclts';
      // A little bar uses the same note pool as the other Leithanien summons.
      const places = tiles({ kind: 'token', id: tokenId });
      if (places.length && this.canSummonToken()) offer([], ({ row, col }) => {
        notes.push({ row, col });
        this.gearEvent('note', notes.at(-1));
        this.supportEvent(music, 'note');
      }, { tiles: places });
      for (const x of hand.filter((v) => op(v, wolf) && r.returnedUids.has(v.uid))) summon(x, [x], noop);
    }
    if (key === 'wolfRecover') for (const x of rows.filter((v) => has(v, wolf))) offer([x], () => {
      this.exile.splice(p.zoneIdx, 1); this.deck.push(p.id); recover(x);
    });
    if (key === 'returnGrow' && room) for (const h of other) offer([h], () => { this.bounceHand(h.uid); grow(); });
    if (key === 'wolfExchange') for (const x of hand.filter((v) => has(v, wolf) && !v.items?.length)) {
      for (const y of deck.filter((v) => has(v, wolf) && v.id !== x.id)) offer([x, y], () => { send(x, 'exile'); search(y); });
    }
    if (key === 'wolfSlow' && r.effectBounceNames.size) offer([], () => arm(key));
    if (key === 'wolfLoan' && !p.items.length) for (const x of hand.filter((v) => op(v, wolf, 4))) summon(x, [x], () => {
      send(p, 'exile'); this.duelRewards.set('loan', this.exile.at(-1));
    });

    const magic = (x) => ['SPELL', 'EQUIP'].includes(this.gd.item(x.id)?.itemType);
    const regular = (x) => this.gd.item(x.id)?.effect?.op.kind === 'normalSpell';
    const isTrap = (x) => this.gd.item(x.id)?.itemType === 'TRAP';
    const core = (x) => this._duelBondsOf(x).filter(isCoreField);
    const tokens = this.boardTokenCount() + notes.length + Number(!!s.chorusTile);
    const bottom = (x) => { take(x); this.deck.push(x.id); };
    const back = () => { this.exile.splice(p.zoneIdx, 1); this.deck.push(p.id); };
    const ice = this._ice();
    const canFreeze = ice.length < DUEL_RULES.freezeCap;
    if (key === 'cashShield') offer([], () => { cash(); shield(p, 0.11); });
    if (key === 'cycleSpell') for (const x of hand.filter(magic)) offer([x], () => { send(x, 'bottom'); draw(); });
    if (key === 'nearAtk' || key === 'element') for (const x of hand) {
      if (key === 'element' || (op(x) && this.gd.tierOf(x.id) >= 4)) offer([x], () => { discard(x); arm(key); });
    }
    if (key === 'red') summon(p, [], noop, () => { s.banTier = 4; s.late.add(p.uid); });
    if (key === 'frontHeal') for (const x of rows.filter(isTrap)) offer([x], () => { bottom(x); s.frontHeal = true; });
    if (key === 'showTwo' || key === 'convertArts') {
      const n = key === 'showTwo' ? 2 : 3;
      for (const group of combos(hand.filter((x) => op(x) && core(x).length), n)) if (diverse(group.map(core), n)) {
        if (n === 3) offer(group, () => arm(key));
        else if (this.deck.length) offer(group, (msg) => this._resolveDeckChoice({ kind: 'reorderTop', n: 3 }, p, msg), { orderIds: this.deck.slice(0, 3) });
      }
    }
    if (key === 'lowPermit' && !r.duelSpecialSummons.length && !r.extraNormalGranted) offer([], () => {
      this._duelApplyOp({ op: { kind: 'grantExtraNormal', maxTier: 1 } }, p, {});
      s.banTier = 1;
    });
    if (key === 'handShield') for (const h of hosts) offer([h], () => { discard(p); shield(h, 0.2); });
    if (key === 'showField' && canDraw) for (const x of hand.filter((v) => this.gd.item(v.id)?.spellType === 'FIELD')) {
      offer([x], () => { draw(); s.discard = p.uid; });
    }
    if (key === 'regenTeam') for (const x of rows.filter((v) => op(v, null, 1))) offer([x], () => { bottom(x); arm(key); });
    if (key === 'payLife') offer([], () => arm(key));
    if (key === 'tea' || key === 'iceCash') for (const ref of ice) if (ref.unlockRound >= this.m.round + 2) offer([ref], () => {
      if (key === 'tea') back();
      else ref.cash = true;
      ref.unlockRound--;
    });
    if (key === 'bounceCash') for (const h of other.filter((v) => op(v, null, 2))) offer([h], () => { this.bounceHand(h.uid); cash(); });
    if (key === 'tin') for (const pair of combos(rows, 2)) offer(pair, () => { banish(self); pair.forEach(bottom); cash(); });
    if (key === 'sameTier' && this.duelSpecialAllowed(p.id, 'hand') && !r.noSpecialUids?.has(p.uid)) for (const h of hosts) {
      if (h.fromRevive || this.gd.tierOf(h.id) !== this.gd.tierOf(p.id)) continue;
      const [row, col] = this.find(h.uid).key.split(',').map(Number);
      const places = tiles(p);
      if (this._legal(p, row, col)) places.push({ row, col });
      if (places.length) offer([h], (msg) => {
        this.bounceHand(h.uid, 'cost');
        this._moveChessToBoard(this.find(p.uid), msg.row, msg.col, 'RIGHT', { countSummon: false });
      }, { tiles: places });
    }
    if (key === 'secondDraw' && r.draws >= 2 && this.deck.length) {
      const top = this.deck.slice(0, 2);
      offer([], noop, { top });
      top.forEach((id, i) => offer([card(id)], () => { this.deck.push(...this.deck.splice(i, 1)); s.deckBottom = true; }, { top, index: i }));
    }
    if (key === 'copyField') for (const h of other) for (const f of core(h)) offer([h], () => s.copied.set(p.uid, f), { fields: [f] });
    if (key === 'prevent') for (const x of rows.filter(regular)) for (const h of hosts) offer([x, h], () => { banish(x); arm(key, h); });
    if (key === 'payBoost') for (const x of hand) for (const h of hosts) offer([x, h], () => { discard(x); arm(key, h); });
    if (key === 'emptyTokens' && !tokens) offer([], () => this.duelRewards.set('empty', true));
    if (key === 'graveShield') for (const x of rows.filter(equip)) for (const h of hosts) wear(x, h, 'grave', () => shield(h, 0.11));
    if (key === 'extraBlock') for (const x of rows.filter(equip)) offer([x], () => { banish(x); arm(key); });
    if (key === 'water' && this.canSummonToken() && this.deployCount < this.deployCap && this.duelSpecialAllowed(p.id, 'hand') && !r.noSpecialUids?.has(p.uid)) {
      const spots = tiles({ kind: 'token', id: 'enemy_9025_aclts' });
      const valid = tiles(p).filter((a) => spots.some((b) => a.row !== b.row || a.col !== b.col));
      if (valid.length) offer([], (msg) => {
        this._moveChessToBoard(this.find(p.uid), msg.row, msg.col, 'RIGHT', { countSummon: false });
        const { row, col } = msg.tiles[0];
        notes.push({ row, col }); this.gearEvent('note', notes.at(-1)); this.supportEvent(music, 'note');
        this.gearBoost(p, 'atkPct', -0.2);
      }, { tiles: valid, notes: spots });
    }
    if (key === 'threeSpells' || key === 'artsPower') {
      const unique = [...new Map(rows.filter(key === 'threeSpells' ? regular : magic).map((x) => [x.id, x])).values()];
      for (const group of combos(unique, 3)) {
        if (key === 'artsPower') offer(group, () => { group.forEach(banish); arm(key); });
        else offer(group, ({ order }) => {
          for (const i of order) bottom(group[i]);
          draw(); draw(); s.noMagic = true;
        }, { bottomOrder: true, orderIds: group.map((x) => x.id) });
      }
    }
    const lat = 'lateranoShip', ib = 'iberiaShip', snow = 'kjeragShip', bear = 'ursusShip';
    const ammo = this.duelCounter('ammo');
    const spend = (n) => this.spendDuelCounter('ammo', n);
    const load = (n) => this.addDuelCounter('ammo', n);
    if (!this._counterWhy('ammo')) {
      if (key === 'loadTwo') offer([], () => load(2));
      if (key === 'loadMagic' && s.magic.size) offer([], () => load(1));
      if (key === 'loadTrap') for (const x of rows.filter((v) => trap(v, lat))) offer([x], () => { bottom(x); load(2); });
      if (key === 'loadOrder' && s.trapSet) offer([], (msg) => {
        load(1);
        if (this.deck.length) this._resolveDeckChoice({ kind: 'reorderTop', n: 2 }, p, msg);
      }, this.deck.length ? { orderIds: this.deck.slice(0, 2) } : {});
    }
    if (key === 'ammoSearch' && ammo) for (const x of deck.filter((v) => normal(v, lat))) offer([x], () => { spend(1); search(x); });
    if (key === 'ammoSelf' && ammo) summon(p, [], () => spend(1), () => arm('firstPhys'));
    if (key === 'ammoSpeed' && ammo >= 2) offer([], () => { spend(2); this.gearBoost(p, 'aspd', 22); });
    if (key === 'globalSlow' && ammo >= 2) offer([], () => { spend(2); arm(key); });
    if (key === 'splash' && ammo >= 3) offer([], () => { spend(3); arm(key); });
    if (key === 'spentSelf' && r.ammoSpentThisRound >= 3) summon(p, [], noop);
    if (key === 'bigMagazine' && ammo >= 4) for (const h of hosts.filter((v) => has(v, lat))) {
      if (JSON.stringify(this.gd.chess(h.id).skill ?? {}).includes('弹药')) offer([h], () => { spend(4); arm(key, h); lock(lat); });
    }
    if (key === 'seaSearch') for (const x of deck.filter((v) => normal(v, ib))) offer([x], () => search(x));
    if (key === 'reagent' && this.duelReagents < 3) offer([], () => this.duelReagents++);
    if (key === 'crewPotion' || (key === 'crewDraw' && canDraw)) for (const h of hosts.filter((v) => has(v, ib) && !v.duelCrew)) {
      for (const x of hand.filter((v) => op(v) && !v.items.length && !v.fromRevive)) offer([h, x], () => {
        this.assignDuelCrew(h, x);
        if (key === 'crewDraw') draw();
        else this.duelReagents = Math.min(3, this.duelReagents + 1);
      });
    }
    if (key === 'uncrew' || key === 'crewTrap') for (const h of hosts.filter((v) => v.duelCrew)) {
      const crew = h.duelCrew;
      const unload = () => { delete h.duelCrew; this._graveEntry(crew, 'cost'); };
      if (key === 'uncrew') for (const x of hand.filter((v) => op(v, ib, 3))) summon(x, [h, crew, x], unload);
      else for (const x of deck.filter((v) => trap(v, ib))) summon(p, [h, crew, x], unload, () => search(x));
    }
    if (key === 'seaRecover') for (const x of rows.filter((v) => op(v, ib, 3))) offer([x], () => { recover(x); shield(p, 0.17); });
    if (key === 'selfCrew' && !p.fromRevive) for (const h of other.filter((v) => has(v, ib) && !v.duelCrew)) offer([h], () => {
      this._detach(this.find(p.uid)); this.removeTokensOf(p.uid); this._clearGrowth(p);
      this._releaseMaterials(p, 'effect'); this.equipToGrave(p); this.returnCopies(p);
      h.duelCrew = p; this.supportEvent(ib, 'crew'); arm('crewHit', h);
    });
    if (key === 'zoneStop' && this.duelReagents) offer([], () => { this.duelReagents--; r.duelCombat.zoneStop = true; });
    if (key === 'longZone' || key === 'strongZone') {
      const n = key === 'strongZone' && !p.duelCrew ? 2 : 1;
      if (this.duelReagents >= n) offer([], () => {
        this.duelReagents -= n;
        (r.duelCombat.zoneBoosts ??= []).push({ targetUid: p.uid, first: true, ...(key === 'longZone' ? { durationBonus: 3 } : { powerPct: 0.45 }) });
      });
    }

    const thawed = r.thawDurations.get('all') || 0;
    const palace = 'duelx:spell_kjeragShip_7';
    if (canFreeze && (key === 'iceDeck' || key === 'iceLow')) for (const x of deck) {
      if (key === 'iceDeck' ? has(x, snow) : op(x, snow, 3)) offer([x], () => {
        this.deck.splice(this.deck.indexOf(x.id), 1);
        this._freeze(this.newPiece(x.kind, x.id), 'deck', 2, null);
        this.deckSeq = (this.deckSeq || 0) + 1;
        this.deck = this.deckRng('ice', this.deckSeq).shuffle(this.deck);
        if (key === 'iceLow') lock(snow);
      });
    }
    if (canFreeze && key === 'iceDraw' && canDraw) for (const x of hand.filter((v) => !v.items?.length)) offer([x], () => {
      this.freezeHandCard(x.uid, null, 2); draw();
    });
    if (canFreeze && key === 'freezeSelf' && !p.items.length) offer([], () => this.freezeHandCard(p.uid, null, 1));
    if (canFreeze && (key === 'iceGrave' || key === 'iceGear' || (key === 'iceGrow' && room))) for (const x of rows) {
      if ((key === 'iceGrave' && !has(x, snow)) || (key === 'iceGear' && !equip(x))) continue;
      offer([x], () => {
        take(x); this._freeze(this.newPiece(x.kind, x.id), 'grave', key === 'iceGrave' ? 1 : 2, key === 'iceGear' ? 'kjera' : null);
        if (key === 'iceGrow') grow();
      });
    }
    if ((key === 'iceSelf' && p.thawRound === this.m.round && p.actualRounds >= 2) || (key === 'thawedSelf' && thawed >= 2)) summon(p, [], noop);
    if (key === 'thawCash' && thawed) offer([], cash);
    if (key === 'thawShield' && p.thawRound === this.m.round) for (const h of hosts) offer([h], () => shield(h, 0.22));
    if (key === 'iceSearch' && thawed >= 2) for (const x of deck.filter((v) => has(v, snow) && magic(v))) offer([x], () => search(x));
    if (key === 'palaceSearch' && s.kjera) for (const x of deck.filter((v) => v.id === palace)) offer([x], () => search(x));
    if (key === 'palaceRecover') for (const x of rows.filter((v) => v.id === palace)) offer([x], () => recover(x));
    if (key === 'sortSpell' && this.deck.length) {
      const top = this.deck.slice(0, 3);
      for (let i = -1; i < top.length; i++) {
        if (i >= 0 && !magic(card(top[i]))) continue;
        const rest = top.filter((_, j) => j !== i);
        offer(i < 0 ? [] : [card(top[i])], ({ order }) => {
          this.deck.splice(0, top.length);
          if (i >= 0) this.deck.unshift(top[i]);
          this.deck.push(...(order ?? []).map((j) => rest[j]));
          if (rest.length) s.deckBottom = true;
        }, { top, ...(rest.length ? { orderIds: rest, bottomOrder: true } : {}) });
      }
    }
    if (key === 'fieldSelf' && s.fieldPlayed) summon(p, [], noop, () =>
      this._installDuelLock({ lock: { scope: 'after', minTier: 4, fields: ['arcaneShip', music] } }));
    if (key === 'sandBind') offer([], () => { banish(self); r.duelCombat.sandBind = true; });
    if (key === 'lift') for (const x of hand.filter(magic)) offer([x], () => { send(x, 'bottom'); arm(key); });
    if (key === 'spellRecover' && s.spells.size >= 2) for (const x of rows.filter(regular)) offer([x], () => {
      take(x); s.forbidden = this._gainDrawnCard(x.id, false)?.uid;
    });
    const flags = this.duelContinuous.filter((x) => x.duelBanner);
    const vacant = this.duelContinuous.length + this.duelTraps.length < 5;
    const flag = (v) => {
      v.duelBanner = true; this.duelContinuous.push(v); s.banners.add(v.id);
    };
    const destroy = (v) => this._destroySupportTarget(v, false);
    if (key === 'flagSearch') for (const x of hand.filter((v) => has(v, bear))) for (const y of deck.filter((v) => normal(v, bear))) {
      offer([x, y], () => { discard(x); search(y); });
    }
    if (key === 'flagDeck' && s.destroyed.has(p.uid) && vacant) for (const x of deck.filter((v) => op(v, bear, 2))) offer([x], () => {
      this.deck.splice(this.deck.indexOf(x.id), 1);
      flag(this.newPiece('chess', x.id));
      this.deckSeq = (this.deckSeq || 0) + 1;
      this.deck = this.deckRng('banner', this.deckSeq).shuffle(this.deck);
    });
    if (key === 'flagDestroy') for (const x of this._defenseCards().filter((v) => v !== p && has(v, bear))) {
      offer([x], () => { destroy(x); draw(); });
    }
    if (key === 'flagReturn' && flags.includes(p)) for (const h of hosts.filter((v) => has(v, bear))) offer([h], () => {
      this.duelContinuous.splice(this.duelContinuous.indexOf(p), 1);
      delete p.duelBanner; this._takeCopies(p); this.stow(p, { allowTemp: true }); this.gearBoost(h, 'hpPct', 0.17);
    });
    if (key === 'flagSelf') for (const x of flags) summon(p, [x], () => destroy(x));
    if (key === 'flagGrow' && room) for (const x of flags) offer([x], () => { destroy(x); grow(); });
    if (key === 'placeFlag' && vacant && !p.items.length) for (const x of hand.filter((v) => op(v, bear))) offer([x], () => {
      this._detach(this.find(p.uid)); this.returnCopies(p); flag(p);
    });
    if ((key === 'destroySelf' && s.destroyed.size) || (key === 'brokenSelf' && s.broken)) summon(p, [], noop);
    if (key === 'graveFlag' && vacant) for (const x of rows.filter((v) => op(v, bear, 3))) offer([x], () => {
      take(x); flag(this.newPiece('chess', x.id));
    });
    if (key === 'doubleFlag') for (const pair of combos(flags, 2)) summon(p, pair, () => pair.forEach(destroy), () => arm(key));
    if (key === 'trapTop') for (const x of hand.filter(isTrap)) offer([x], () => { send(x, 'top'); cash(); });
    if (key === 'bounceSlow' && [...r.returnedUids].some((uid) => uid !== p.uid)) offer([], () => arm(key));
    if (key === 'returnDraw' && r.returnedUids.has(p.uid) && canDraw) offer([], () => {
      draw(); s.bottom = p; s.topReturn = true;
    });
    if (key === 'smallSplash' || (key === 'moveSlow' && s.transfer.size) || (key === 'trapShield' && s.trapSet)) offer([], () => arm(key));
    if (key === 'trapBack') for (const t of this.duelTraps.filter((v) => !v.revealed)) offer([t.piece], () => {
      this.duelTraps.splice(this.duelTraps.indexOf(t), 1);
      this.stow(t.piece, { allowTemp: true }); s.blocked.add(t.piece.id); arm(key);
    });
    if (key === 'digMagic' && s.digMagic) summon(p, [], noop);
    if (key === 'fright') for (const x of rows.filter(isTrap)) offer([x], () => { banish(x); arm(key); });
    if (key === 'gearTop') for (const x of rows.filter(equip)) offer([x], () => { take(x); this.deck.unshift(x.id); });
    if (key === 'oneRecover') for (const x of rows.filter((v) => op(v, null, 1))) offer([x], () => { back(); recover(x); });
    if (key === 'wearSelf') for (const x of hand.filter((v) => equip(v) && this._fits(p, v.id, {}))) summon(p, [x], noop, () => {
      this._detach(this.find(x.uid)); this._wear(p, x);
    });
    if (key === 'gearBlood') for (const x of p.items) for (const h of hosts) offer([x, h], () => {
      discard(x); this.gearBoost(h, 'atkPct', 0.28); arm(key, h);
    });
    if (key === 'takeGear') for (const h of other) for (const x of h.items) wear(x, p, 'board', () => { shield(h, 0.17); shield(p, 0.17); });
    if (key === 'oneShield') for (const h of hosts.filter((v) => op(v, null, 1))) offer([h], () => shield(h, 0.17));
    if (key === 'gearDef') for (const x of p.items) offer([x], () => {
      this._detach(this.find(x.uid)); this.stow(x, { allowTemp: true }); this.gearBoost(p, 'defPct', 0.28);
    });
    if (key === 'gearNear') for (const x of hand.filter(equip)) for (const h of hosts) wear(x, h, 'hand', () => arm(key, h));
    if (key === 'tokensSelf' && tokens >= 2) summon(p, [], noop);
    if (key === 'tokenHp' || key === 'tokenGear') {
      const pieces = [...this.board.values()].filter((x) => x.kind === 'token');
      for (const t of [...pieces, ...notes, ...(s.chorusTile ? [s.chorusTile] : [])]) {
        const extra = t.uid ? {} : { noteIndex: t === s.chorusTile ? notes.length : notes.indexOf(t) };
        const release = () => {
          if (t.uid) this._detach(this.find(t.uid));
          else if (t === s.chorusTile) { delete s.chorusTile; s.chorus = false; }
          else removeNote(t);
        };
        for (const x of rows.filter((v) => key === 'tokenHp' ? op(v) : equip(v))) {
          const refs = t.uid ? [t, x] : [x];
          if (key === 'tokenHp') offer(refs, () => { bottom(x); t.duelHp = true; }, extra);
          else {
            offer(refs, () => { release(); recover(x); }, extra);
            if (this._fits(p, x.id, {})) offer([...refs, p], () => {
              release(); take(x); const it = this.newPiece('item', x.id); this._restoreStock(it); this._wear(p, it);
            }, extra);
          }
        }
      }
    }
    if (key === 'sendDraw' && canDraw) for (const x of hand.filter((v) => op(v))) offer([x], () => { this._supportDiscard(x); draw(); });
    if (key === 'twoTraps') for (const pair of combos(rows.filter(isTrap), 2)) if (pair[0].id !== pair[1].id) {
      offer(pair, () => { pair.forEach(banish); this.gearBoost(p, 'atkPct', 0.22); });
    }
    if (key === 'trapDig' && !p.items.length) dig(3, isTrap, false, noop, [], () => send(p, 'exile'));
    if (key === 'tribute') for (const h of other) offer([h], () => {
      this._detach(this.find(h.uid)); this.toGrave(h, 'sacrifice'); this.gearBoost(p, 'atkPct', 0.33); shield(p, 0.2);
    });
    if (key === 'tributeSelf' && s.tribute) summon(p, [], noop, () => arm(key));
    return out;
  }
}
