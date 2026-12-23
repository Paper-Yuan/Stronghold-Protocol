import { deriveSeed } from '../../sim/rng.js';

const ref = ({ id, uid, kind }) => ({ id, uid, kind });
const where = (ps, h) => ps.find(h.uid).key.split(',').map(Number);

const STATIC_GEAR = Object.freeze({
  solvent: { atkPct: 0.4 },
  snowcloak: { hpPct: 0.15, blockCnt: -1, taunt: -1 },
  catapult: { aspd: 15, hpPct: -0.2 },
  hammerTremor: { atkPct: 0.2 },
  goliath: { hpPct: 0.25 },
  hammerSturdy: { atkPct: 0.25 },
  aegisShield: { defPct: 0.2, shield: 0.15 },
  buzzer: { hpPct: 0.4, taunt: 1 },
  hammerBurn: { atkPct: 0.3 },
  enforcerBaton: { atkPct: 0.2 },
  pegasusHelm: { hpPct: 0.6 },
  hammerVolt: { atkPct: 0.3 },
  volatileFlask: { artsPct: 0.25 },
  aegisField: { blockCnt: 2, defPct: 0.2 },
  enforcerGas: { artsPct: 0.15 },
  pegasusSpear: { atkPct: 0.5 },
  morphIso: { atkPct: 0.12, defPct: 0.12, hpPct: 0.12 },
  leechHeart: { atkPct: 0.3, aspd: 30 },
  hammerUlt: { atkPct: 0.35 },
  harmonyCore: { atkPct: 0.5 },
  laser: { atkPct: 0.2, artsPct: 0.15 },
  smellingSalt: { defPct: 0.2, shield: 0.15 },
  bizPack: { atkPct: 0.15, aspd: 10 },
  sarkazHorn: { atkPct: 0.2 },
  teekazRoot: { atkPct: 0.3, hpPct: 0.3 },
  rhodesRing: { defPct: 0.15, hpPct: 0.15 },
  rhodesArc: { artsPct: 0.25 },
  chaodabei: { hpPct: 0.25 },
  expressDelivery: { aspd: 25 },
  trophy: { atkPct: 0.18, defPct: 0.18 },
  mujicaMask: { atkPct: 0.2, aspd: 15 },
  seesArmband: { atkPct: 0.2, hpPct: 0.15 },
  seesEvoker: { artsPct: 0.25, aspd: 15 },
  seesUniform: { hpPct: 0.3, defPct: 0.3 },
  pocketRune: { resFlat: 20 },
});

const COMBAT_GEAR = new Set([
  'solvent', 'tonic', 'hammerTremor', 'hammerSturdy', 'multiDose', 'camo', 'hammerBurn',
  'shieldDrone', 'm3Cocoon', 'enforcerBaton', 'kineticXbow', 'leechBeak', 'hammerVolt',
  'enforcerGas', 'kineticAccel', 'leechHeart', 'hammerUlt', 'finiteAccel', 'dormantProgeny', 'tearGas',
]);

const EQUIP_FUNDS = Object.freeze({
  coin: 1, thriftyDoll: 1, greedyDoll: 2, letter: 1, piggybank: 3, passbook: 2,
  promoCoupon: 1, knightBank: 3, banteng: 2, gaoluCheck: 2, luckyCoin: 3,
});
const EQUIP_DRAW = new Set(['dogtag', 'dispatch', 'comm', 'pager', 'beaconEquip', 'mimic', 'specDice', 'hrRecord']);
const EQUIP_BOOST = Object.freeze({
  docProj: { atkPct: 0.15, defPct: 0.15, hpPct: 0.15 },
  hrDoc: { atkPct: 0.15, hpPct: 0.15 },
  mutantCell: { atkPct: 0.15 },
});

export class PlayerEquipment {
  gearEvent(event, value, host) {
    const s = this.round?.support;
    if (!s) return;
    for (const h of host ? [host] : this._hosts()) for (const it of h.items ?? []) {
      const k = this.gd.item(it.id)?.equipmentKey;
      if (!k) continue;
      if (event === 'attach' && value === it) {
        it.attachedRound = this.m.round;
        if (k === 'ice' && it.thawRound === this.m.round) this.gearOnce(k, () => s.shields.add(h));
        if (k === 'arm' && !it.mode) it.mode = 'atkPct';
      }
      if ((event === 'replace' || event === 'transfer') && (!value || value === it)) {
        if (k === 'hammer') this.gearOnce(k, () => { it.movedRound = this.m.round; });
        if (k === 'pioneer') this.gearOnce(k, () => this.gearBoost(h, 'aspd', 15));
      }
      if (event === 'banner' && k === 'mask') this.gearOnce(k, () => this.gearBoost(h, 'hpPct', 0.15));
      if (event === 'thaw' && k === 'tear') this.gearOnce(k, () => { it.freezeRound = this.m.round; });
      if (event === 'sacrifice' && k === 'grenade') s.grenade = true;
      if (event !== 'attach') s.events.set(it.uid + ':gear:' + event, value ?? true);
    }
  }

  gearOnce(k, run) {
    const used = this.round.support.used;
    if (used.has('gear:' + k)) return;
    used.add('gear:' + k);
    run();
  }

  gearBoost(h, stat, amount) {
    const map = this.round.spellBuffs;
    const b = map.get(h.uid) ?? {};
    map.set(h.uid, { ...b, [stat]: (b[stat] ?? 0) + amount });
  }

  gearSnapshot(h, buffs, shields) {
    const gear = [];
    const round = this.round;
    const add = (stat, value) => { buffs[stat] = (buffs[stat] ?? 0) + value; };
    for (const it of h.items ?? []) {
      const k = this.gd.item(it.id)?.equipmentKey;
      if (!k) continue;
      if (k === 'hammer' && it.movedRound !== this.m.round) add('defPct', 0.12);
      if (k === 'hammer' && it.movedRound === this.m.round) shields.push({ key: k, ratio: 0.12 });
      if (k === 'blade') add('atkPct', (h.materials?.length ?? 0) * 0.04);
      if (k === 'signet' && round.returnedUids.has(h.uid)) shields.push({ key: k, ratio: 0.2 });
      if (k === 'rune' && round.support.spells.size >= 2) add('artsPct', 0.12);
      if (k === 'arm') add(it.mode ?? 'atkPct', it.mode === 'defPct' ? 0.18 : 0.1);
      if (k === 'guard') {
        const [r, c] = where(this, h);
        if (this._hosts().some((other) => {
          const [row, col] = where(this, other);
          return Math.abs(r - row) + Math.abs(c - col) === 1;
        })) add('defPct', 0.15);
      }
      if (k === 'shield') {
        add('aspd', -8);
        add('blockCnt', 1);
      }
      const stat = STATIC_GEAR[k];
      if (stat) for (const [sk, sv] of Object.entries(stat)) {
        if (sk === 'shield') shields.push({ key: k, ratio: sv });
        else add(sk, sv);
      }
      if (k === 'mercTag') {
        const distinct = Math.min(8, new Set(this._hosts().flatMap((x) => this._duelBondsOf(x))).size);
        if (distinct) { add('atkPct', distinct * 0.06); add('hpPct', distinct * 0.06); }
      }
      if (k === 'watch' && round.support.normal.has(h.uid)) gear.push(k);
      if (k === 'wake' && h.duelCrew) gear.push(k);
      if (k === 'code' && this._distinctGrave({ field: 'kazimierzShip', kind: 'operator' }) >= 4) gear.push(k);
      if (k === 'reload' && round.ammoSpentThisRound >= 2) gear.push(k);
      if (k === 'tear' && it.freezeRound === this.m.round) gear.push(k);
      if (k === 'ration' && it.attachedRound === this.m.round && round.specialUids.has(h.uid)) gear.push(k);
      if (k === 'steam' && this._hosts().some((x) => x !== h && x.items?.length)) gear.push(k);
      if (k === 'immortal' && !this.duelImmortalSpent) gear.push(k);
      if (['kit', 'scope'].includes(k) || COMBAT_GEAR.has(k)) gear.push(k);
    }
    return gear;
  }

  gearChoices(out) {
    const s = this.round.support;
    const hosts = this._hosts();
    for (const h of [...hosts, ...this.hand.filter((x) => x?.items?.length)]) for (const it of h.items ?? []) {
      const rec = this.gd.item(it.id);
      const k = rec?.equipmentKey;
      const key = 'gear:' + k;
      if (!k || s.used.has(key)) continue;
      const event = (type) => s.events.get(it.uid + ':gear:' + type);
      const offer = (targets, run, branch) => {
        const salt = JSON.stringify([this.m.round, h.uid, it.uid, targets.map(ref), branch]);
        const effectId = 'duelx.fx_gear_' + deriveSeed(0, salt) + '_' + deriveSeed(1, salt);
        out.push({ card: it, key, run, view: { uid: it.uid, cardId: it.id, effectId, n: 1, text: rec.desc,
          targets: [h, ...targets].map(ref), branch } });
      };
      if (k === 'suit' && event('bounce')) offer([], () => this.addFunds(1, { reason: 'duelx' }));
      if (!hosts.includes(h)) continue;
      if (this._yanRoom() && ((k === 'carve' && event('replace')) || (k === 'urn' && event('paid')))) {
        offer([], () => this._placeYan(it, 1));
      }
      if (k === 'sample' && event('detach')) for (const x of event('detach')) {
        const rows = this.graveEntries();
        const row = rows.find((r) => r.uid === x.uid && !r.revived);
        if (row) offer([x], () => {
          rows.splice(rows.indexOf(row), 1);
          this.deck.push(x.id);
          this.drawOne();
        });
      }
      if (k === 'drum') for (const t of s.notes) if (event('note') === t) {
        offer([], () => { t.shield = true; });
      }
      if (k === 'compass' && event('empty') && this.deck.length) {
        const ids = this.deck.slice(0, 3);
        const permute = (a, rest) => {
          if (!rest.length) offer(a.map((id) => ({ id, kind: this.gd.chess(id) ? 'chess' : 'item' })),
            () => this.deck.splice(0, a.length, ...a));
          for (const id of new Set(rest)) {
            const left = rest.slice();
            left.splice(left.indexOf(id), 1);
            permute([...a, id], left);
          }
        };
        permute([], ids);
      }
      if (k === 'glove') for (const item of h.items) if (item !== it) for (const dest of hosts) {
        if (dest === h) continue;
        const run = this._movement({ op: { kind: 'transferEquip' } }, it, { equipUid: item.uid, targetUid: dest.uid });
        if (run) offer([item, dest], () => {
          run();
          this.gearBoost(dest, 'atkPct', 0.08);
        });
      }
      if (it.attachedRound !== this.m.round) continue;
      if (k === 'arm') for (const [i, mode] of ['atkPct', 'defPct'].entries()) offer([], () => { it.mode = mode; }, i + 1);
      if (EQUIP_FUNDS[k]) offer([], () => this.addFunds(EQUIP_FUNDS[k], { reason: 'duelx' }));
      if (EQUIP_DRAW.has(k) && (this.deck.length || this.graveEntries().length)) offer([], () => this.drawOne());
      if (EQUIP_BOOST[k]) offer([], () => {
        for (const [sk, sv] of Object.entries(EQUIP_BOOST[k])) this.gearBoost(h, sk, sv);
      });
      if (k === 'echo' && !this._counterWhy('ammo')) offer([], () => this.addDuelCounter('ammo', 1));
      if (k === 'flag' && this.deck.length) offer([], () => {
        const id = this.deck[0];
        this.millDeck(1);
        if (this.gd.chess(id)) this.gearBoost(h, 'aspd', 8);
      });
      if (k === 'tea') for (const x of this.hand) {
        if (!x || x.kind === 'token' || x.items?.length || !this._duelCardBonds(x.id).includes('sargonShip')) continue;
        offer([x], () => {
          this._detach(this.find(x.uid));
          if (x.kind === 'item') this.releaseItemStock(x);
          else this.returnCopies(x);
          this.deck.unshift(x.id);
          this.addFunds(1, { reason: 'duelx' });
        });
      }
    }
  }
}
