// DUEL private choices. Rebuild the legal moves on submit; never deserialize a client operation.
import { deriveSeed } from '../../sim/rng.js';
import { DUEL_RULES } from '../../../shared/duel-rules.js';
import { FIELD, freeSlot, tileKey } from '../board.js';
import { ERR } from '../../../shared/constants.js';
import { OK, fail } from './common.js';

const hammer = 'p3:chess_item_1_01_e_a';
const ice = 'duelx:spell_kjeragShip_4';
const flag = 'duelx:spell_ursusShip_3';
const music = 'lethaniaShip';
const high = { fields: [music], minTier: 4 };
const part = (p) => ({ id: p.id, uid: p.uid, kind: p.kind });

export class PlayerSupports {
  supportEvent(field, event, value = true, continuous = false) {
    const s = this.round?.support;
    if (!s) return;
    for (const p of continuous ? this.duelContinuous : [this.duelField]) {
      if (p && this.gd.item(p.id)?.field === field) s.events.set(p.uid + ':' + event, value);
    }
  }

  supportThaw(p) {
    const s = this.round.support;
    s.thawed.add(p.id);
    if (this.gd.item(this.duelField?.id)?.field !== 'kjeragShip') return;
    this.supportEvent('kjeragShip', 'thaw');
    if (p.actualRounds >= 2 && !s.used.has('thawFunds')) {
      s.used.add('thawFunds');
      this.addFunds(1, { reason: 'duelx' });
    }
  }

  assignDuelCrew(host, crew) {
    if (!this.round?.support || !this._hosts().includes(host) || host.duelCrew || host === crew
      || crew?.kind !== 'chess' || crew.fromRevive || crew.items?.length || crew.materials?.length
      || this.find(crew.uid)?.area !== 'hand') return false;
    this._detach(this.find(crew.uid));
    this.returnCopies(crew);
    host.duelCrew = crew;
    this.supportEvent('iberiaShip', 'crew');
    this.dirty();
    return true;
  }

  finishSupports() {
    const s = this.round?.support;
    for (const uid of s?.late ?? []) if (this.find(uid)?.area === 'board') this.bounceHand(uid);
    s?.late.clear();
    for (const [pos, h] of s?.away ?? []) {
      this.board.set(pos, h);
      s.personalShield.set(h.uid, 0.17);
      this.grantTokensFor(h);
    }
    s?.away.clear();
    if (s?.hammer === this.duelField?.uid && s?.hammer != null && this._distinctBoardEquipment() >= 3) {
      const index = this.deck.indexOf(hammer);
      if (index >= 0) this._supportSearch(index);
    }
    if (s?.bottom) {
      const x = this.hand.find((v) => v && v.kind !== 'token' && !v.items?.length);
      if (x) this.bottomHand(x);
    }
    if (s?.discard) {
      const p = this.hand.find((x) => x && x.kind !== 'token');
      if (p) this._supportDiscard(p);
    }
  }

  bottomHand(x) {
    this._detach(this.find(x.uid));
    if (x.kind === 'item') this.releaseItemStock(x);
    else this.returnCopies(x);
    if (this.round.support.topReturn) this.deck.unshift(x.id);
    else this.deck.push(x.id);
    delete this.round.support.topReturn;
    delete this.round.support.bottom;
  }

  _supportDiscard(p) {
    this._detach(this.find(p.uid));
    this.toGrave(p, 'effect');
    delete this.round.support.discard;
  }

  _supportSearch(i) {
    const [id] = this.deck.splice(i, 1);
    const card = this._gainDrawnCard(id);
    this.deckSeq = (this.deckSeq || 0) + 1;
    this.deck = this.deckRng('support', this.deckSeq).shuffle(this.deck);
    return card;
  }

  supportSnapshot() {
    const s = this.round.support;
    const keys = [this.duelField, ...this.duelContinuous].filter(Boolean).map((p) => this.gd.item(p.id)?.effect?.op.key).filter(Boolean);
    const substitutes = {};
    if (keys.includes('kazimierzShip_continuous')) for (const host of this._hosts()) {
      const [r, c] = this.find(host.uid).key.split(',').map(Number);
      const card = this.hand.findLast((p) => p?.kind === 'chess' && this._duelBondsOf(p).includes('kazimierzShip') && this._legal(p, r, c));
      if (card) substitutes[host.uid] = card.id;
    }
    return {
      keys, substitutes, names: s.names.size, notes: s.notes.map((t) => ({ ...t })), chorus: !!s.chorus, ...(s.chorusTile ? { chorusTile: { ...s.chorusTile } } : {}),
      sand: s.sand + (this._hosts().some((v) => v.id === 'p1:char_4138_narant') ? 2 : 0), buriedSand: !!s.buriedSand, giant: (this.round.thawDurations.get('all') ?? 0) >= 2,
      flags: this.duelContinuous.filter((p) => p.duelBanner).length,
      material: s.material && this._hosts().some((p) => p.uid === s.material.host &&
        p.materials?.some((m) => m.uid === s.material.uid)) ? { ...s.material } : null,
    };
  }

  supportView() {
    if (!this.round.support) return {};
    const actions = this.supportOptions().map(({ view }) => view);
    const s = this.round.support;
    return {
      ...(actions.length ? { supportActions: actions } : {}),
      ...(s.notes.length ? { notes: s.notes.map((t) => ({ ...t })) } : {}),
      ...(this.duelReagents ? { reagents: this.duelReagents } : {}),
    };
  }

  resolveSupport(msg) {
    const choice = this.supportOptions().find(({ view: v }) => v.effectId === msg.effectId &&
      v.uid === msg.uid && v.zone === msg.zone && v.zoneIdx === msg.zoneIdx);
    if (!choice) return fail(ERR.BAD_TARGET);
    const { run, key, card, view } = choice;
    if (key) {
      this.round.support.used.add(key);
      this._recordDuelActivation(card, {});
    }
    run();
    this._logDuelTrigger(card, { id: view.effectId, trigger: 'onActivate', op: { kind: 'placeSpell', text: view.text } });
    this.recompute();
    this.dirty();
    return OK;
  }

  supportOptions() {
    const s = this.round?.support;
    const out = [];
    if (!s || this._gate()) return out;
    const hosts = this._hosts();
    const hand = this.hand.filter((p) => p && p.kind !== 'token');
    const follow = (card, targets, run) => out.push({ card, run, view: {
      uid: card.uid, cardId: card.id, n: 1, text: this.gd.chess(card.id).duelText, targets: targets.map(part),
      effectId: 'duelx.fx_follow_' + card.uid + '_' + targets.map((v) => v.uid).join('_'),
    } });
    const rose = hosts.find((v) => v.uid === s.discard);
    if (rose) {
      for (const x of hand) follow(rose, [x], () => this._supportDiscard(x));
      return out;
    }
    if (s.buried && !s.buriedUsed) follow(s.buried, [], () => { s.buriedUsed = true; s.buriedSand = true; });
    for (const x of hand.filter((v) => v.haroldRound === this.m.round)) for (const h of hosts) {
      if (!this._fits(h, x.id, {})) continue;
      follow({ uid: x.uid, id: 'p3:char_4114_harold' }, [x, h], () => {
        delete x.haroldRound;
        this._detach(this.find(x.uid));
        this._wear(h, x);
        s.personalShield.set(h.uid, (s.personalShield.get(h.uid) || 0) + 0.22);
      });
    }
    if (s.bottom) {
      const card = s.bottom;
      return hand.filter((x) => !x.items?.length).map((x) => ({
        card, run: () => this.bottomHand(x), view: { uid: card.uid, cardId: card.id, n: 1, text: this.gd.chess(card.id).duelText,
          targets: [part(x)], effectId: 'duelx.fx_bottom_' + card.uid + '_' + x.uid },
      }));
    }
    const grave = this.graveEntries();
    const is = (p, f) => (p.kind ? this._duelBondsOf(p) : this._duelCardBonds(p.id)).includes(f);
    const cards = [this.duelField, ...this.duelContinuous].filter((p) => p && !p.duelBanner);
    for (const [i, row] of grave.entries()) {
      if ((row.id === ice || row.id === flag) && !row.revived) cards.push({ ...row, zone: 'grave', zoneIdx: i });
    }
    for (const card of cards) {
      const rec = this.gd.item(card.id);
      if (!rec?.spellType || rec.field === 'yanShip' || !this._duelRegistered(rec.effect)) continue;
      const f = rec.field;
      const field = card === this.duelField;
      const own = hosts.filter((p) => is(p, f));
      const count = new Set(own.map((p) => p.id)).size;
      const event = (k) => s.events.get(card.uid + ':' + k);
      const mark = (k, v) => s.events.set(card.uid + ':' + k, v);
      const offer = (n, targets, run, tile, branch, follow = false) => {
        const key = follow ? null : card.id + ':' + (card.id === ice || card.id === flag ? 1 : n);
        if (s.used.has(key)) return;
        const source = card.zone ? { zone: 'grave', zoneIdx: card.zoneIdx } : { uid: card.uid };
        const text = rec.desc.split('①②③④'[n - 1] + '：').at(-1).split(/[①②③④]：/)[0];
        const refs = targets.map(part);
        const salt = JSON.stringify([this.m.round, card.id, card.uid, n, refs, tile, branch, follow,
          f === 'sargonShip' && !field ? this.deck.slice(0, 3) : null]);
        const effectId = 'duelx.fx_' + deriveSeed(0, salt).toString(36) + '_' + deriveSeed(1, salt).toString(36);
        out.push({ card, key, run, view: { ...source, effectId, cardId: card.id, n, text, targets: refs, tile, branch } });
      };
      const buff = (p, value) => {
        const b = this.round.spellBuffs.get(p.uid) ?? {};
        this.round.spellBuffs.set(p.uid, { ...b, atkPct: (b.atkPct ?? 0) + value });
      };
      const tiles = (p, remove, visit) => {
        for (let row = FIELD.r0; row <= FIELD.r1; row++) for (let col = FIELD.c0; col <= FIELD.c1; col++) {
          const occ = this.board.get(tileKey(row, col));
          if ((!occ || occ === remove) && this._legal(p, row, col)) visit({ row, col });
        }
      };
      if (card.zone) {
        const pay = () => {
          grave.splice(card.zoneIdx, 1);
          this._exileEntry(card, 'cost');
        };
        if (card.id === flag && !this.round.summonDiscount) offer(2, [], () => {
          pay();
          this.round.summonDiscount = { field: f, n: 1 };
        });
        if (card.id === ice && this._ice().length < DUEL_RULES.freezeCap) {
          const rows = this.exileEntries();
          [...rows, card].forEach((p, i) => {
            if (is(p, f)) offer(2, [p], () => {
              pay();
              rows.splice(i, 1);
              this._freeze(this.newPiece(p.kind, p.id), 'exile', 1, null);
            });
          });
        }
        continue;
      }
      if (f === 'egirShip') {
        if (field) {
          const p = hosts.find((h) => h.uid === event('replace'));
          if (p) grave.forEach((row, graveIdx) => {
            const plan = this._movement({ op: { kind: 'attachMaterial', from: 'grave', field: f, maxTier: 2 } }, card, { hostUid: p.uid, graveIdx });
            if (plan) offer(1, [p, row], plan);
          });
          for (const h of own) for (const m of h.materials ?? []) offer(3, [h, m], () => {
            s.material = { host: h.uid, uid: m.uid, id: m.id };
          });
        } else {
          for (const h of hosts) for (const m of h.materials ?? []) for (const dest of own) {
            if (dest === h || dest.materials?.length >= DUEL_RULES.materialCap) continue;
            offer(1, [h, m, dest], () => {
              h.materials.splice(h.materials.indexOf(m), 1);
              (dest.materials ??= []).push(m);
              this.supportEvent(f, 'transfer', true, true);
            });
          }
          if (event('transfer') && (hand.length || freeSlot(this.hand) >= 0) && (this.deck.length || grave.length)) offer(2, [], () => {
            this.drawOne();
            s.discard = card.uid;
          });
          if (hand.length && s.discard === card.uid) for (const p of hand) offer(2, [p], () => this._supportDiscard(p), null, null, true);
        }
      }
      if (f === 'kazimierzShip') {
        if (field && event('mill') && this.deck.length) {
          const top = this.deck.slice(0, 2).map((id) => ({ id, kind: this.gd.chess(id) ? 'chess' : 'item' }));
          offer(1, top, () => {});
          if (top.length === 2 && top[0].id !== top[1].id) offer(1, top.reverse(), () => {
            this.deck.unshift(...this.deck.splice(0, 2).reverse());
          });
        }
        if (!field && this.deck.length >= 2) offer(1, [], () => {
          const ids = this.deck.slice(0, 2);
          this.millDeck(2);
          if (ids.some((id) => is({ id }, f))) mark('recover', ids);
        });
        const ids = event('recover');
        if (ids) for (const p of grave) if (is(p, f) && !ids.includes(p.id) && this.gd.item(p.id)?.itemType === 'TRAP') {
          offer(1, [p], () => {
            grave.splice(grave.indexOf(p), 1);
            this._gainDrawnCard(p.id, false);
            mark('recover', null);
          }, null, null, true);
        }
      }
      if (f === music) {
        if ((field ? event('note') : count >= 1) && this.canSummonToken()) {
          tiles({ kind: 'token', id: 'enemy_9025_aclts' }, null, (t) => offer(1, [], () => {
            s.notes.push(t);
            this.gearEvent('note', t);
            if (field) this._installDuelLock({ lock: { ...high, scope: 'after' } });
            else this.supportEvent(f, 'note');
          }, t, 1));
        }
        if (field && count >= 3) offer(3, [], () => { s.chorus = true; });
        if (!field && count >= 2 && (this.deck.length || grave.length)) for (const t of s.notes) {
          offer(1, [], () => {
            s.notes.splice(s.notes.indexOf(t), 1);
            this.drawOne();
          }, t, 2);
        }
        if (!field && count >= 4 && this.funds > 0 && this.deployCount < this.deployCap
          && this.round.duelSpecialSummons.every((p) => this._matchesLock(p, high))) {
          for (const id of new Set(this.deck)) {
            if (!this.gd.chess(id) || !is({ id }, f) || !this.duelSpecialAllowed(id, 'deck')) continue;
            const p = { id, kind: 'chess' };
            tiles(p, null, (t) => offer(1, [p], () => {
              this.funds--;
              this.deck.splice(this.deck.indexOf(id), 1);
              const unit = this.newPiece('chess', id);
              this._takeCopies(unit);
              this.board.set(tileKey(t.row, t.col), unit);
              this._installDuelLock({ lock: { ...high, scope: 'fullRound' } });
              this.grantTokensFor(unit);
              this.recordDuelSpecial(id, 'deck');
              this.triggerDuelEffects('onSpecialSummon', { piece: unit });
            }, t, 3));
          }
        }
      }
      if (f === 'victoriaShip') {
        if (field && event('gear')) offer(1, [], () => this.addFunds(1, { reason: 'duelx' }));
        if (field && this._distinctBoardEquipment() >= 3 && this.deck.includes(hammer)) offer(3, [], () => { s.hammer = card.uid; });
        if (!field) for (const h of hosts) for (const item of h.items) for (const dest of hosts) {
          const plan = this._movement({ op: { kind: 'transferEquip' } }, card, { equipUid: item.uid, targetUid: dest.uid });
          if (plan) offer(1, [h, item, dest], () => { plan(); buff(dest, 0.1); });
        }
      }
      if (f === 'sargonShip') {
        if (field && event('dig')) offer(1, [], () => { s.sand++; });
        if (!field && this.deck.length) {
          const top = this.deck.slice(0, 3);
          const hits = [...new Set(top.filter((id) => is({ id }, f)))];
          for (const id of hits.length ? hits : [null]) {
            offer(1, id ? [{ id, kind: this.gd.chess(id) ? 'chess' : 'item' }] : [], () => {
              if (id) this._resolveDeckChoice({ kind: 'excavate', n: 3, pick: 1, to: 'hand' }, card, { pickIndices: [top.indexOf(id)] });
              else {
                this._resolveDeckChoice({ kind: 'excavate', n: 3, pick: 0, to: 'hand' }, card, { pickIndices: [] });
                s.sand++;
              }
            });
          }
        }
      }
      if (f === 'siracusaShip' || f === 'ursusShip') {
        const bounce = f === 'siracusaShip';
        if (field && bounce && event('bounce') && !this.round.extraNormalGranted) offer(1, [], () => {
          this._duelApplyOp({ op: { kind: 'grantExtraNormal', allowedFields: [f], maxTier: 3 } }, card, {});
        });
        if (field && !bounce && event('banner')) for (const id of new Set(this.deck)) {
          if (this.gd.chess(id) && is({ id }, f) && this.gd.tierOf(id) <= 3) {
            offer(1, [{ id, kind: 'chess' }], () => this._supportSearch(this.deck.indexOf(id)));
          }
        }
        if (field) continue;
        const sources = bounce ? own : [this.duelField, ...this.duelContinuous, ...own, ...this.duelTraps.map((t) => t.piece)]
          .filter((p) => p && p !== card && is(p, f));
        for (const h of sources) for (const p of hand) {
          if (p.kind !== 'chess' || !is(p, f) || this.round.noSpecialUids?.has(p.uid) || !this.duelSpecialAllowed(p.id, 'hand')) continue;
          if (bounce && (h.fromRevive || freeSlot(this.hand) < 0 || this.gd.tierOf(p.id) > this.gd.tierOf(h.id))) continue;
          if (this.deployCount - Number(hosts.includes(h)) >= this.deployCap) continue;
          const banner = !bounce && hosts.includes(h) && !h.fromRevive && !s.banners.has(h.id)
            && this.duelContinuous.length + this.duelTraps.length < 5;
          for (const keep of banner ? [false, true] : [false]) tiles(p, h, (t) => offer(1, [h, p], () => {
            if (bounce) this.bounceHand(h.uid);
            else this._destroySupportTarget(h, keep);
            this._moveChessToBoard(this.find(p.uid), t.row, t.col, 'RIGHT', { countSummon: false });
          }, t, keep ? 2 : 1));
        }
      }
      if (f === 'lateranoShip') {
        if (event(field ? 'normal' : 'trap') && !this._counterWhy('ammo')) offer(1, [], () => this.addDuelCounter('ammo', field ? 1 : 2));
        if (!field && this.duelCounter('ammo')) for (const p of own) offer(2, [p], () => {
          this.spendDuelCounter('ammo', 1);
          buff(p, 0.08);
        });
      }
      if (f === 'iberiaShip') {
        if (field && event('crew') && this.duelReagents < 3) offer(1, [], () => { this.duelReagents++; });
        if (!field && this.duelReagents >= 2) for (const p of hosts) {
          if (!['旅骨', '引星棘刺'].includes(this.gd.chess(p.id)?.name)) continue;
          offer(1, [p], () => {
            this.duelReagents -= 2;
            (this.round.duelCombat.zoneBoosts ??= []).push({ targetUid: p.uid, extra: true, copyRatio: 0.7 });
          });
        }
      }
      if (f === 'kjeragShip' && this._ice().length < DUEL_RULES.freezeCap) {
        if (field && event('thaw')) for (const p of grave) {
          if (p.revived || !is(p, f) || ![...s.thawed].some((id) => id !== p.id)) continue;
          offer(1, [p], () => {
            grave.splice(grave.indexOf(p), 1);
            this._freeze(this.newPiece(p.kind, p.id), 'grave', 2, null);
          });
        }
        if (!field) for (const p of hand) if (is(p, f)) for (const h of hosts) offer(1, [p, h], () => {
          this.freezeHandCard(p.uid, null, 2);
          s.shields.add(h);
        });
      }
    }
    this.gearChoices(out);
    if (s.reorder && s.reorder.seq === this.deckSeq && s.reorder.top.every((id, i) => this.deck[i] === id)) {
      const { card, top } = s.reorder;
      for (const reverse of [false, true]) {
        const ids = reverse ? [...top].reverse() : top;
        const targets = ids.map((id) => ({ id, kind: this.gd.chess(id) ? 'chess' : 'item' }));
        const effectId = 'duelx.fx_sort_' + deriveSeed(card.uid, JSON.stringify([ids, reverse]));
        const text = this.gd.item(card.id).desc;
        out.push({ card, view: { uid: card.uid, cardId: card.id, effectId, n: 1, targets, text }, run: () => {
          this.deck.splice(0, 2, ...ids);
          delete s.reorder;
        } });
      }
    }
    return s.discard ? out.filter((o) => o.card.uid === s.discard && !o.key) : out;
  }

  _destroySupportTarget(p, keep) {
    this.round.support.destroyed.add(p.uid);
    if (p.kind === 'chess' && !p.duelBanner) this.round.support.broken = true;
    if (p === this.duelField) this.duelField = null;
    else if (this.duelContinuous.includes(p)) this.duelContinuous.splice(this.duelContinuous.indexOf(p), 1);
    else if (this.duelTraps.some((t) => t.piece === p)) this.duelTraps.splice(this.duelTraps.findIndex((t) => t.piece === p), 1);
    else this._detach(this.find(p.uid));
    this._clearGrowth(p);
    if (keep) {
      this.removeTokensOf(p.uid);
      this._releaseMaterials(p, 'effect');
      this.equipToGrave(p);
      this.returnCopies(p);
      this.round.support.banners.add(p.id);
      p.duelBanner = true;
      this.duelContinuous.push(p);
    } else {
      if (p.duelBanner) {
        this.gearEvent('banner');
        this.supportEvent('ursusShip', 'banner');
        this._graveEntry(p, 'effect');
      } else this.toGrave(p, 'effect');
    }
  }
}
