import { isCoreField } from '../../duelx/fields.js';
import { deriveSeed } from '../../sim/rng.js';
import { DUEL_RULES } from '../../../shared/duel-rules.js';
import { FIELD, tileKey } from '../board.js';
import { ERR } from '../../../shared/constants.js';
import { OK, fail } from './common.js';

const ref = ({ id, uid, kind }) => ({ id, uid, kind });
const same = (a, b) => a.row === b.row && a.col === b.col;

export class PlayerNormalSpells {
  _castNormal(loc, ef, msg) {
    const p = loc.piece;
    if (this._duelUsed(p, ef)) return fail(ERR.RATE);
    if (this.funds < ef.cost?.funds) return fail(ERR.NO_FUNDS);
    const plan = this._normalPlans(p, ef).find(({ view }) => view.choiceId === msg.choiceId);
    if (!plan) return fail(ERR.BAD_TARGET);
    const { orderIds, tiles, notes } = plan.view;
    const order = msg.order;
    if (orderIds && (!Array.isArray(order) || order.length !== orderIds.length || new Set(order).size !== order.length
      || !order.every((i) => Number.isInteger(i) && i >= 0 && i < order.length))) return fail(ERR.BAD_TARGET);
    if (tiles && !tiles.some((t) => same(t, msg))) return fail(ERR.BAD_TARGET);
    const note = msg.tiles?.[0];
    if (notes && (!note || same(note, msg) || !notes.some((t) => same(t, note)))) return fail(ERR.BAD_TARGET);
    this._duelBook(p, ef);
    this._detach(loc);
    this._duelPayCost(ef, p, msg);
    plan.run(msg);
    this.toGrave(p, 'effect', { detail: 'activate' });
    this._recordDuelActivation(p, ef);
    this.supportEvent('lateranoShip', 'normal');
    this._logDuelTrigger(p, ef);
    this.recompute();
    this.dirty();
    return OK;
  }

  // Private legal choices only. Rebuild the closures from live state before paying.
  _normalPlans(p, ef) {
    const out = [];
    if (this.round.support.noMagic || this.round.support.forbidden === p.uid || this._duelUsed(p, ef) || this.funds < ef.cost?.funds) return out;
    const key = ef.op.key;
    const [f, n] = key.split('_');
    const s = this.round.support;
    const has = (id) => this._duelCardBonds(id).includes(f);
    const op = (id) => this.gd.chess(id) && has(id);
    const low = (id) => this.gd.tierOf(id) <= 3;
    const equip = (id) => this.gd.item(id)?.itemType === 'EQUIP';
    const card = (id) => ({ id, kind: this.gd.chess(id) ? 'chess' : 'item' });
    const hosts = this._hosts();
    const own = hosts.filter((x) => this._duelBondsOf(x).includes(f));
    const hand = this.hand.filter((x) => x && x !== p && x.kind !== 'token' && !x.fromRevive && !x.items?.length && !x.materials?.length);
    const grave = this.graveEntries();
    const rows = grave.filter((x) => !x.revived && op(x.id));
    const deck = [...new Set(this.deck)].sort();
    const take = (x) => grave.splice(grave.indexOf(x), 1);
    const recover = (x) => {
      take(x);
      return this._gainDrawnCard(x.id, false);
    };
    const offer = (refs, run, extra = {}) => {
      const view = { targets: refs.map(ref), ...extra };
      const salt = JSON.stringify([this.m.round, p.uid, key, view]);
      const choiceId = deriveSeed(0, salt).toString(36) + '_' + deriveSeed(1, salt).toString(36);
      out.push({ view: { ...view, choiceId }, run });
    };
    const lock = (...other) => this._installDuelLock({ lock: { scope: 'after', minTier: 4, fields: [f, ...other] } });
    const tiles = (id) => {
      const list = [];
      for (let row = FIELD.r0; row <= FIELD.r1; row++) for (let col = FIELD.c0; col <= FIELD.c1; col++) {
        if (!this.board.has(tileKey(row, col)) && this._legal({ kind: 'chess', id }, row, col)) list.push({ row, col });
      }
      return list;
    };
    const drop = (x, t) => this._moveChessToBoard(this.find(x.uid), t.row, t.col, 'RIGHT', { countSummon: false });
    const canDrop = (id, from) => this.deployCount < this.deployCap && this.duelSpecialAllowed(id, from);
    const search = (id) => this._supportSearch(this.deck.indexOf(id));

    const core = (id) => this._duelCardBonds(id).filter(isCoreField);
    if (key === 'staple_1') {
      if (this.deck.length + grave.length >= 1) for (const x of hand) offer([x], () => {
        this._detach(this.find(x.uid));
        this.toGrave(x, 'cost');
        this.drawOne();
        this.drawOne();
      });
    } else if (key === 'staple_2') {
      if (this.canReviveChess()) for (const x of grave) {
        if (x.revived || x.kind !== 'chess' || !canDrop(x.id, 'grave')) continue;
        const places = tiles(x.id);
        if (places.length) offer([x], (msg) => this._duelOpRevive({}, { ...msg, graveIdx: grave.indexOf(x) }), { tiles: places });
      }
    } else if (key === 'staple_3') {
      if (!this.round.extraNormalGranted) offer([], () => this._duelApplyOp({ op: { kind: 'grantExtraNormal' } }, p, {}));
    } else if (key === 'staple_4') {
      for (const h of hosts) offer([h], () => this.bounceHand(h.uid));
    } else if (key === 'staple_5') {
      offer([], () => this._duelApplyOp({ id: ef.id, op: { kind: 'buffAtk', field: 'all', pct: 0.15 } }, p, {}));
    } else if (key === 'staple_12') {
      for (const x of hand.filter((v) => v.kind === 'chess')) for (const id of deck) {
        if (x.id === id || !this.gd.chess(id) || this.gd.tierOf(x.id) !== this.gd.tierOf(id)
          || core(x.id).some((field) => core(id).includes(field))) continue;
        offer([x, card(id)], () => {
          this._detach(this.find(x.uid));
          this.returnCopies(x);
          const gained = search(id);
          this.deck.push(x.id);
          (this.round.noSpecialUids ??= new Set()).add(gained.uid);
        });
      }
    } else if (key === 'staple_13') {
      const top = this.deck.slice(0, 4);
      if (top.length) for (let i = -1; i < top.length; i++) {
        const orderIds = top.filter((_, j) => j !== i);
        offer(i < 0 ? [] : [card(top[i])], (msg) => {
          if (i >= 0) { this.deck.push(...this.deck.splice(i, 1)); s.deckBottom = true; }
          if (orderIds.length) this._resolveDeckChoice({ kind: 'reorderTop', n: orderIds.length }, p, msg);
        }, { ...(orderIds.length ? { orderIds } : {}), ...(i < 0 ? {} : { index: i }), top });
      }
    } else if (key === 'staple_14') {
      const exile = this.exileEntries();
      for (const x of exile) for (const y of grave) if (!y.revived && x.id !== y.id) offer([x, y], () => {
        exile.splice(exile.indexOf(x), 1);
        this._graveEntry(x, 'effect');
        take(y);
        this.deck.push(y.id);
      });
    } else if (key === 'staple_15') {
      for (const [i, a] of hosts.entries()) for (const b of hosts.slice(i + 1)) {
        for (const left of core(a.id)) for (const right of core(b.id)) {
          if (left === right) continue;
          for (const x of hand) {
            if (x.kind !== 'chess' || !core(x.id).includes(left) || !core(x.id).includes(right)
              || this.round.noSpecialUids?.has(x.uid) || !canDrop(x.id, 'hand')) continue;
            const places = tiles(x.id);
            if (places.length) offer([a, b, x], (msg) => {
              drop(x, msg);
              this._installDuelLock({ lock: { scope: 'after', minTier: 4, fields: [left, right] } });
            }, { tiles: places, fields: [left, right] });
          }
        }
      }
    } else if (key === 'staple_16') {
      if (!this.round.deckEquipUsed && this._ice().length < DUEL_RULES.freezeCap && (this.deck.length || grave.length)) {
        for (const x of hand.filter((v) => equip(v.id))) offer([x], () => {
          this.freezeHandCard(x.uid, null, 1);
          this.round.blockDeckEquip = true;
          this.drawOne();
        });
      }
    } else if (key === 'sargonShip_1') {
      const top = this.deck.slice(0, 4);
      if (!top.length) return out;
      const reorder = (msg) => this._resolveDeckChoice({ kind: 'reorderTop', n: top.length }, p, msg);
      offer([], reorder, { orderIds: top });
      top.forEach((id, i) => {
        if (!has(id)) return;
        for (const x of hand) {
          const orderIds = top.slice();
          orderIds[i] = x.id;
          offer([card(id), x], (msg) => {
            this._detach(this.find(x.uid));
            if (x.kind === 'item') this.releaseItemStock(x);
            else this.returnCopies(x);
            this.deck[i] = x.id;
            this._gainDrawnCard(id);
            reorder(msg);
          }, { orderIds, index: i });
        }
      });
    } else if (key === 'sargonShip_2') {
      for (const x of rows.filter((r) => low(r.id))) {
        const top = [x.id, ...this.deck.slice(0, 2)];
        top.forEach((id, i) => {
          if (op(id)) offer([x, card(id)], () => {
            take(x);
            this.deck.unshift(x.id);
            this._resolveDeckChoice({ kind: 'excavate', n: 3, to: 'hand' }, p, { pickIndices: [i] });
          }, { index: i, top });
        });
      }
    } else if (key === 'kazimierzShip_1') {
      for (const id of deck.filter(op)) offer([card(id)], () =>
        this._resolveDeckChoice({ kind: 'sendDeckToGrave' }, p, { deckIdx: this.deck.indexOf(id) }));
    } else if (key === 'ursusShip_1') {
      if (this.duelTraps.length + this.duelContinuous.length < 5) for (const id of deck.filter((v) => op(v) && low(v))) {
        offer([card(id)], () => {
          this.deck.splice(this.deck.indexOf(id), 1);
          this.deckSeq = (this.deckSeq || 0) + 1;
          this.deck = this.deckRng('banner', this.deckSeq).shuffle(this.deck);
          const banner = this.newPiece('chess', id);
          banner.duelBanner = true;
          s.banners.add(id);
          this.duelContinuous.push(banner);
        });
      }
    } else if (n === '1') {
      for (const id of deck) {
        if (f === 'iberiaShip' ? !['旅骨', '引星棘刺', '瑰盐'].includes(this.gd.chess(id)?.name)
          : !(op(id) && low(id)) && !(f === 'victoriaShip' && equip(id) && has(id))) continue;
        offer([card(id)], () => {
          search(id);
          if (f === 'iberiaShip') this.duelReagents = Math.min(3, (this.duelReagents || 0) + 1);
          if (f === 'lethaniaShip' && s.chorus) this.addFunds(1, { reason: 'duelx' });
          if (f === 'siracusaShip' && this.round.returnedUids.size && this.deck.length >= 2) {
            s.reorder = { card: p, top: this.deck.slice(0, 2), seq: this.deckSeq };
          }
        });
        if (f === 'yanShip' && this._yanRoom()) for (const h of own) offer([card(id), h], () => {
          search(id);
          this._placeYan(h, 1);
        });
        if (f === 'egirShip' && this.round.materialAdds < DUEL_RULES.materialTurnAddCap) for (const h of own) {
          if ((h.materials?.length || 0) >= DUEL_RULES.materialCap) continue;
          offer([card(id), h], () => {
            const x = search(id);
            this._detach(this.find(x.uid));
            this.returnCopies(x);
            (h.materials ??= []).push(x);
            this.round.materialAdds++;
          });
        }
        if (f === 'lateranoShip' && this.duelCounter('ammo') && (this.deck.length > 1 || grave.length)) {
          offer([card(id)], () => {
            search(id);
            this.spendDuelCounter('ammo', 1);
            this.drawOne();
          }, { draw: true });
        }
        if (f === 'kjeragShip' && this._ice().length < DUEL_RULES.freezeCap && (this.deck.length > 1 || grave.length)) {
          offer([card(id)], () => {
            this.freezeHandCard(search(id).uid, null, 2);
            this.drawOne();
          }, { draw: true });
        }
      }
    } else if (['yanShip', 'kazimierzShip', 'ursusShip'].includes(f)) {
      const costs = f === 'yanShip' ? this._yanPayments(2) : f === 'ursusShip'
        ? this.duelContinuous.filter((x) => x.duelBanner).map((x) => [x]) : [[]];
      for (const x of rows) {
        if (!this.canReviveChess() || !canDrop(x.id, 'grave') || (f === 'yanShip' && this.gd.tierOf(x.id) > 4)) continue;
        const places = tiles(x.id);
        if (!places.length) continue;
        for (const pay of costs) {
          if (f === 'ursusShip' && pay[0].id === x.id) continue;
          offer([...pay, x], (msg) => {
            if (f === 'ursusShip') this._destroySupportTarget(pay[0], false);
            else for (const y of pay) y.personalCounters.yan--;
            this._duelOpRevive({ field: f }, { ...msg, graveIdx: grave.indexOf(x) });
            if (f === 'yanShip') lock();
            if (f === 'kazimierzShip') lock('lethaniaShip');
          }, { tiles: places });
        }
      }
    } else if (f === 'egirShip') {
      for (const h of hosts) for (const [i, m] of (h.materials ?? []).entries()) {
        for (const x of rows) if (x.id !== m.id) offer([h, m, x], () => {
          this._detachPlan(p, { hostUid: h.uid, materialIndices: [i] }, 1)();
          recover(x);
        });
      }
    } else if (f === 'victoriaShip') {
      for (const x of grave.filter((r) => !r.revived && equip(r.id))) {
        offer([x], () => recover(x));
        if (own.length) for (const h of hosts) if (this._fits(h, x.id, {})) offer([x, h], () => {
          const item = recover(x);
          this._detach(this.find(item.uid));
          this._wear(h, item);
        });
      }
    } else if (f === 'lateranoShip') {
      if (this.duelCounter('ammo') >= 2) for (const x of rows) {
        const gain = () => {
          this.spendDuelCounter('ammo', 2);
          return recover(x);
        };
        offer([x], gain);
        if (low(x.id) && canDrop(x.id, 'hand')) {
          const places = tiles(x.id);
          if (places.length) offer([x], (msg) => drop(gain(), msg), { tiles: places });
        }
      }
    } else if (f === 'kjeragShip') {
      for (const x of this._ice()) {
        if (x.unlockRound > this.m.round + 1) offer([x], () => { x.unlockRound--; });
        else for (const id of deck) if (has(id) && this.gd.item(id)?.itemType === 'TRAP') {
          offer([x, card(id)], () => search(id));
        }
      }
    } else if (f === 'iberiaShip') {
      for (const h of own.filter((x) => !x.duelCrew)) for (const x of [...hand.filter((v) => op(v.id)), ...rows]) {
        for (const other of [null, ...hosts.filter((v) => v.duelCrew)]) {
          offer([h, x, ...(other ? [other.duelCrew] : [])], () => {
            if (grave.includes(x)) {
              take(x);
              h.duelCrew = this.newPiece('chess', x.id);
              this.supportEvent(f, 'crew');
            } else this.assignDuelCrew(h, x);
            if (other) {
              const crew = other.duelCrew;
              delete other.duelCrew;
              this._gainDrawnCard(crew.id, false);
            }
          });
        }
      }
    } else if (f === 'siracusaShip' || f === 'lethaniaShip') {
      for (const x of this.hand.filter((v) => v && !this.round.noSpecialUids?.has(v.uid) && op(v.id) && canDrop(v.id, 'hand'))) {
        const places = tiles(x.id);
        if (!places.length) continue;
        if (f === 'siracusaShip' && this.round.returnedUids.has(x.uid)) offer([x], (msg) => {
          drop(x, msg);
          lock('lethaniaShip');
        }, { tiles: places });
        if (f === 'lethaniaShip' && this.canSummonToken()) {
          const notes = [];
          for (let row = FIELD.r0; row <= FIELD.r1; row++) for (let col = FIELD.c0; col <= FIELD.c1; col++) {
            if (!this.board.has(tileKey(row, col)) && this._legal({ kind: 'token', id: 'enemy_9025_aclts' }, row, col)) notes.push({ row, col });
          }
          const valid = places.filter((t) => notes.some((v) => !same(v, t)));
          if (valid.length) offer([x], (msg) => {
            drop(x, msg);
            const { row, col } = msg.tiles[0];
            s.notes.push({ row, col });
            this.gearEvent('note', s.notes.at(-1));
            this.supportEvent(f, 'note');
            lock();
          }, { tiles: valid, notes });
        }
      }
    } else if (n === '2') {
      for (const x of rows) offer([x], () => recover(x));
    } else {
      const buffs = {
        skillfulShip: { aspd: 15 },
        preciShip: { atkPct: 0.15 },
        steadShip: { defPct: 0.25, shield: 0.15 },
        arcaneShip: { artsPct: 0.18 },
        swiftShip: { aspd: 20 },
        raidShip: { atkPct: 0.18 },
      }[f];
      if (buffs) for (const h of own) offer([h], () => {
        const cur = this.round.spellBuffs.get(h.uid) ?? {};
        const next = { ...cur };
        for (const [k, v] of Object.entries(buffs)) {
          if (k === 'shield') s.personalShield.set(h.uid, (s.personalShield.get(h.uid) || 0) + v);
          else next[k] = (next[k] || 0) + v;
        }
        this.round.spellBuffs.set(h.uid, next);
      });
    }
    return out;
  }
}
