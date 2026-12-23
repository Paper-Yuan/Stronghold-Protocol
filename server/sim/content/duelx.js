// server/sim/content/duelx.js — 决斗模拟's battle side: M2a's armed 魔陷 + M2b's 干员 combat 五元组.
//
// Where the data comes from: PREP folds the play set's tuples onto the player input —
//   * `ps.round.duelCombat` (a 魔陷 armed by `g.activate`) → `ps.input.duelCombat` (buffAtk / trapLeak, M2a);
//   * a 干员's record `effects[]` entries with `phase: 'combat'` → `unit.duelEffects` in `ps.input.units[]` (M2b:
//     onDeploy / aura / onKill / onDown), written by server/match/player/round.js battleInput.
// This module is the only consumer: it reads `battle.players[].input` and installs hooks.
//
// The gate is the first line of `install`: a battle whose `modeId` is not one of 决斗模拟's installs ZERO listeners, so an
// official / 湮灭 / 炸惊 / 超限 battle runs exactly the frames it always did (the 294 golden scenarios depend on it).
//
// Everything here reuses an engine primitive — no parallel system:
//   buffAtk / buffDef / buffRange   support.directMods + support.passiveBuff (直接乘算; `rangeExtend` is an ADD_KEYS entry)
//   damage / heal                   battle.dealDamage / battle.heal
//   stun / slow                     battle.applyStatus (sim/buffs.js turns `slow.value` into `moveMul = 1 − v`)
//   aura removal                    battle.removeBuff(unit, key) — an aura dies with its source
//   onDown revive                   content/items/battle.js reviveNow (the official 复活 path: a free redeploy in place)
//
// 确定性: pure ESM, no Node API, no Math.random / clocks; distances through `detmath.hypot`; every enemy pick is ordered by
// (distance, id) so two runs of the same seed fire in the same order.

import { isDuelMode } from '../../../shared/duel-constants.js';
import { installSupports } from './duelSupports.js';
import { installOperators } from './duelOperators.js';
import { installEquipment } from './duelEquipment.js';
import { installDefenseTraps } from './duelTraps.js';
import { hypot } from '../detmath.js';
import { reviveNow } from './items/battle.js';
import { spawnYanyou } from './tokens.js';
import * as S from './support/index.js';
import { makeZone } from './kits/shared/tier1.js';

/** How close to its final waypoint an enemy counts as 「临近终点」 (tiles). */
const LEAK_RADIUS = 0.75;
/** How long the 陷阱's 减速 lasts (seconds) — [ASSUMED] the card text says 3 s. */
const SLOW_SECONDS = 3;
/** `death` hook priority: beside the official 复活 (items/battle.js PRIO_RESPAWN = 13), after it. */
const PRIO_ON_DOWN = 12;
const EMPTY = Object.freeze([]);

/**
 * Install this battle's 决斗模拟 content. A battle that is not 决斗模拟 gets nothing at all.
 * @param {any} battle
 */
export function install(battle) {
  if (!battle || !isDuelMode(battle.modeId)) return;
  const players = Array.isArray(battle.players) ? battle.players : [];

  // ---- M2a: 蓄势的魔陷 -------------------------------------------------------------------------------------------
  for (const ps of players) {
    const armed = ps && ps.input && ps.input.duelCombat;
    installSnapshots(battle, ps);
    installEquipment(battle, ps);
    installOperators(battle, ps);
    if (!armed) continue;
    if (armed.yanStreet > 0) installYanStreet(battle, ps, armed.yanStreet);
    if (armed.lethalTraps?.length) installLethal(battle, ps, armed.lethalTraps);
    if (armed.supports) installSupports(battle, ps, armed);
    if (armed.zoneStop || armed.sandBind || armed.defenseTraps?.length || armed.supports?.sand || armed.supports?.buriedSand || armed.supports?.keys?.includes('sargonShip_field')) {
      installDefenseTraps(battle, ps, { defenseTraps: [], ...armed });
    }
    if (armed.zoneBoosts?.length) installZones(battle, ps.playerId, armed.zoneBoosts);
    if (armed.exitZones?.length) installExitZones(battle, ps.playerId, armed.exitZones);
    // Keep both field ids and the 'all' selector. Only field-specific buffs need a membership check.
    const buffs = Array.isArray(armed.buffs) ? armed.buffs.filter((b) => typeof b?.field === 'string' && b.field.length > 0) : [];
    const traps = Array.isArray(armed.traps) ? armed.traps.filter((t) => t && Number.isFinite(t.dmg) && t.dmg >= 0) : [];
    if (buffs.length) installBuffs(battle, ps.playerId, buffs);
    if (traps.length) installTraps(battle, ps.playerId, traps, armed.snapshot);
  }

  // ---- M2b: 干员 combat 五元组 -----------------------------------------------------------------------------------
  /** uid → the combat tuples the prep handed this unit (they are not copied onto the Unit by the engine). */
  const armedByUid = new Map();
  for (const ps of players) {
    const units = ps && ps.input && Array.isArray(ps.input.units) ? ps.input.units : [];
    for (const u of units) if (u && Number.isInteger(u.uid) && Array.isArray(u.duelEffects) && u.duelEffects.length) armedByUid.set(u.uid, u.duelEffects);
  }
  // Dragons are independent of operator tuples.
  for (const ps of players) {
    const armed = ps && ps.input && ps.input.duelCombat;
    if (!armed) continue;
    if (Array.isArray(armed.dragons) && armed.dragons.length) installDragons(battle, ps.playerId, armed.dragons);

  }

  if (!armedByUid.size) return; // M2a may have installed above; nothing else to do

  /** `${unit.id}:${effectId}` → uses this battle (a `turn` limit and a `game` limit are the same in one battle). */
  const used = new Map();
  /** buffKey → the unit it currently sits on (an aura is one buff per (source, tuple) on one member). */
  const auras = new Map();

  const effectsOf = (u) => {
    if (!u) return EMPTY;
    if (Array.isArray(u.duelEffects) && u.duelEffects.length) return u.duelEffects;
    return armedByUid.get(u.uid) || EMPTY;
  };
  const isOp = (u) => !!u && u.kind === 'op';
  /** Is the tuple's budget still open? Booking happens AFTER the op really applied: a deploy that finds no enemy in reach
   *  must not burn the per-game use. */
  const canUse = (u, ef) => !ef || !ef.limit || !(ef.limit.n > 0) || (used.get(`${u.id}:${ef.id}`) || 0) < ef.limit.n;
  const book = (u, ef) => {
    if (!ef || !ef.limit || !(ef.limit.n > 0)) return;
    const key = `${u.id}:${ef.id}`;
    used.set(key, (used.get(key) || 0) + 1);
  };

  // ---- onDeploy / aura / onKill / onDown ------------------------------------------------------------------------

  /** The nearest living enemies of `u` (distance, then id — deterministic), at most `n`. */
  const nearestEnemies = (u, n) => {
    const want = Number.isInteger(n) && n > 0 ? n : 1;
    const out = [];
    for (const e of battle.enemies) {
      if (!e || !e.alive || e.side !== 'enemy') continue;
      if (e.ownerId && e.ownerId !== u.ownerId) continue;
      out.push({ e, d: hypot(e.x - u.x, e.y - u.y) });
    }
    out.sort((a, b) => (a.d === b.d ? a.e.id - b.e.id : a.d - b.d));
    return out.slice(0, want).map((x) => x.e);
  };

  const buffFor = (op) => {
    if (op.kind === 'buffAtk') return S.directMods({ atk: op.pct });
    if (op.kind === 'buffDef') return S.directMods({ def: op.pct });
    if (op.kind === 'buffRange') return { rangeExtend: Number.isInteger(op.n) && op.n > 0 ? op.n : 1 };
    return null;
  };

  /** Apply one onDeploy tuple; false when it had nothing to work on (its budget then stays open). */
  const applyDeploy = (u, ef) => {
    const op = ef.op || {};
    if (op.kind === 'damage') {
      const stun = Number.isFinite(op.dur) && op.dur > 0 ? op.dur : (Number.isFinite(op.stunDur) && op.stunDur > 0 ? op.stunDur : 0);
      const amount = u.s.atk * (Number.isFinite(op.pct) ? op.pct : 1);
      const victims = nearestEnemies(u, op.n);
      if (!victims.length) return false;
      for (const e of victims) {
        battle.dealDamage({ source: u, credit: u, target: e, amount, type: 'arts', tags: ['duelx'] });
        if (stun > 0 && e.alive) battle.applyStatus(e, 'stun', { duration: stun, source: u });
      }
      return true;
    }
    if (op.kind === 'slow') {
      const duration = Number.isFinite(op.dur) && op.dur > 0 ? op.dur : 3;
      const victims = nearestEnemies(u, op.n);
      if (!victims.length) return false;
      for (const e of victims) battle.applyStatus(e, 'slow', { duration, source: u, value: Number.isFinite(op.slowPct) ? op.slowPct : 0.4 });
      return true;
    }
    if (op.kind === 'heal') {
      const targets = op.target === 'self' ? [u] : S.playerOps(battle, u.ownerId, { fieldOnly: true });
      for (const ally of targets) if (ally && ally.alive) battle.heal({ source: u, target: ally, amount: ally.s.maxHp * (Number.isFinite(op.pct) ? op.pct : 0.15) });
      return true;
    }
    const mods = buffFor(op);
    if (!mods) return false;
    S.passiveBuff(battle, u, `duelx:deploy:${u.id}:${ef.id}`, mods);
    return true;
  };

  const runDeploy = (u) => {
    for (const ef of effectsOf(u)) {
      if (ef.trigger !== 'onDeploy' || ef.phase !== 'combat') continue;
      if (!canUse(u, ef)) continue;
      if (applyDeploy(u, ef)) book(u, ef);
    }
  };

  /**
   * 在场光环: every aura source re-states the buffs it grants; whatever a dead source was granting is removed in the same
   * pass, so an aura dies with its source (the design's 「离场即撤」) and a member that leaves the field loses it too.
   */
  const syncAuras = () => {
    const next = new Map();
    for (const ps of players) {
      const pid = ps && ps.playerId;
      if (!pid) continue;
      const sources = S.playerOps(battle, pid, { fieldOnly: true });
      const members = S.playerOps(battle, pid, { fieldOnly: true });
      for (const src of sources) {
        for (const ef of effectsOf(src)) {
          if (ef.trigger !== 'aura' || ef.phase !== 'combat') continue;
          const op = ef.op || {};
          if (typeof op.field !== 'string' || !op.field) continue;
          const mods = buffFor(op);
          if (!mods) continue;
          // one buff PER TARGET: two same-field allies must both receive it (M2b review: the key had no `:${u.id}`)
          for (const u of members) {
            if (!S.isMember(battle, u, op.field)) continue;
            next.set(`duelx:aura:${src.id}:${ef.id}:${u.id}`, { unit: u, mods });
          }
        }
      }
    }
    for (const [key, v] of next) {
      if (auras.get(key) === v.unit) continue;
      S.passiveBuff(battle, v.unit, key, v.mods);
    }
    for (const [key, unit] of [...auras]) {
      const still = next.get(key);
      if (still && still.unit === unit) continue;
      if (unit && unit.alive) battle.removeBuff(unit, key);
    }
    auras.clear();
    for (const [key, v] of next) auras.set(key, v.unit);
  };

  const runKill = (u) => {
    for (const ef of effectsOf(u)) {
      if (ef.trigger !== 'onKill' || ef.phase !== 'combat') continue;
      if (!canUse(u, ef)) continue;
      const op = ef.op || {};
      // 业主口径：干员卡牌的叠层效果不在战斗中结算 —— onKill 只保留一次性回血，不再有战斗内叠攻
      if (op.kind !== 'heal') continue;
      if (u.alive) battle.heal({ source: u, target: u, amount: u.s.maxHp * (Number.isFinite(op.pct) ? op.pct : 0.2) });
      book(u, ef);
    }
  };

  /** 被击倒原地复活 (onDown): the official 复活 primitive, then the HP is clamped to the tuple's `hp` (1 血). */
  const runDown = (c) => {
    const u = c && c.unit;
    if (!isOp(u)) return;
    for (const ef of effectsOf(u)) {
      if (ef.trigger !== 'onDown' || ef.phase !== 'combat' || !ef.op || ef.op.kind !== 'revive') continue;
      if (!canUse(u, ef)) continue;
      if (!reviveNow(battle, c, 'duelx:onDown')) continue;
      if (Number.isInteger(ef.op.hp) && ef.op.hp > 0) u.hp = Math.min(u.hp, ef.op.hp);
      book(u, ef);
      break;
    }
  };

  battle.on('deploy', (c) => {
    const u = c && c.unit;
    if (!isOp(u) || u.side !== 'ally') return;
    runDeploy(u);
    syncAuras();
  });
  battle.on('kill', (c) => {
    const u = c && c.killer;
    if (isOp(u)) runKill(u);
  });
  battle.on('death', (c) => {
    runDown(c);
    syncAuras();
  }, { priority: PRIO_ON_DOWN });
  // The opening board: units deploy BEFORE the enemies spawn, so an `onDeploy` that found nothing in reach retries once on
  // the first tick (its budget is still open — a no-op never books a use).
  let opening = true;
  battle.on('tick', () => {
    if (!opening) return;
    opening = false;
    for (const ps of players) {
      if (!ps || !ps.playerId) continue;
      for (const u of S.playerOps(battle, ps.playerId, { fieldOnly: true })) runDeploy(u);
    }
    syncAuras();
  });
}

/**
 * 本回合强化 (buffAtk): the owner's 干员 in the selected field (or 'all') gain `pct` ATK (直接乘算). Applied to the
 * units already deployed and to every one that arrives later (summon / revive / redeploy) through the same `deploy` hook.
 */
function installBuffs(battle, pid, buffs) {
  const grant = (u) => {
    if (!u || u.kind !== 'op' || u.side !== 'ally' || u.ownerId !== pid) return;
    for (const b of buffs) {
      if (b.field !== 'all' && !S.isMember(battle, u, b.field)) continue;
      const pct = Number.isFinite(b.pct) && b.pct > 0 ? b.pct : 0.25;
      // idempotent by key: a redeployed unit replaces its own buff instead of stacking a second one
      S.passiveBuff(battle, u, `duelx:${b.id}`, S.directMods({ atk: pct }));
    }
  };
  for (const u of S.playerOps(battle, pid)) grant(u);
  battle.on('deploy', (c) => { if (c && c.unit) grant(c.unit); });
}

/**
 * 炎佑大龙 (summonDragon, 炎): at battle start, the 0.3 × sum of the player's deployed 【炎】 operators' ATK / max HP is
 * granted to the official 炎佑 token (content/tokens.js spawnYanyou — the same primitive the 炎 bond uses), `atkScale`
 * applied as the persistent ATK multiplier. Registered at PREP, materialised once here.
 */
function installYanStreet(battle, ps, count) {
  const pid = ps.playerId;
  const ids = new Set((ps.input.units ?? []).filter((u) => u.duelTraits?.bonds?.includes('yanShip')).map((u) => u.uid));
  const member = (u) => u?.ownerId === pid && u.kind === 'op' && (ids.has(u.uid) || u.def.bonds?.includes('yanShip'));
  const grant = (u) => {
    if (member(u)) S.passiveBuff(battle, u, 'duelx:yanStreet', S.directMods({ atk: count * 0.02 }));
  };
  for (const u of S.playerOps(battle, pid)) grant(u);
  battle.on('deploy', ({ unit }) => grant(unit));
  if (count < 3) return;
  battle.on('battleStart', () => {
    const group = S.playerOps(battle, pid, { fieldOnly: true }).filter(member);
    if (!group.length) return;
    const elements = ['neural', 'erosion', 'burn', 'apoptosis', 'necrosis'];
    battle.on('hit', ({ source, target, dmg }) => {
      if (!member(source) || !dmg.attackId || target.side !== 'enemy') return;
      const element = elements[Math.floor(battle.rng() * elements.length)];
      battle.dealElementDamage({ source, target, amount: source.s.atk * 0.2, element, tags: ['duelx'] });
    });
    battle.every(0.5, () => {
      for (const e of battle.enemies) {
        if (!e.alive || (e.ownerId && e.ownerId !== pid)) continue;
        for (const buff of e.buffs) if (buff.flags?.burstLock && Number.isFinite(buff.timeLeft)) buff.timeLeft -= 0.1;
      }
    });
    if (count < 6) return;
    const dragonsAlive = battle.allyUnits.filter((u) => u.ownerId === pid && u.alive && u.kind === 'token' && u.defId === 'enemy_9012_acloon').length;
    const room = 3 - dragonsAlive;
    if (room <= 0) return;
    spawnYanyou(battle, pid, {
      count: Math.min(room, count >= 9 ? 2 : 1),
      atk: group.reduce((n, u) => n + u.s.atk, 0) * 0.3,
      hp: group.reduce((n, u) => n + u.s.maxHp, 0) * 0.3,
      atkMul: count >= 9 ? 1.5 : 1, dmgTakenMul: count >= 9 ? 0.1 : 1,
    });
  });
}

function installDragons(battle, pid, dragons) {
  battle.on('battleStart', () => {
    let atk = 0;
    let hp = 0;
    for (const u of S.playerOps(battle, pid, { fieldOnly: true })) {
      if (!S.isMember(battle, u, 'yanShip')) continue;
      atk += u.s.atk;
      hp += u.s.maxHp;
    }
    for (const d of dragons) {
      spawnYanyou(battle, pid, {
        atk: atk * 0.3, hp: hp * 0.3,
        atkMul: Number.isFinite(d.atkScale) && d.atkScale > 0 ? d.atkScale : 1,
        dmgTakenMul: 1, count: 1,
      });
    }
  });
}

function installSnapshots(battle, ps) {
  const byUid = new Map();
  for (const u of ps.input?.units || []) if (u.duelSnapshot) byUid.set(u.uid, u.duelSnapshot);
  if (!byUid.size) return;
  battle.on('battleStart', () => {
    for (const u of S.playerOps(battle, ps.playerId, { fieldOnly: true })) {
      const snap = byUid.get(u.uid);
      if (!snap) continue;
      byUid.delete(u.uid);
      const b = snap.buffs || {};
      const ratio = u.hpRatio;
      // Native ASPD is additive points. +20% means +20 points on the 100-point scale.
      const aspd = (b.aspd ?? 0) + 100 * (b.aspdPct ?? 0);
      S.passiveBuff(battle, u, 'duelx:growth', S.directMods({ atk: b.atkPct, def: b.defPct, hp: b.hpPct }, {
        aspd,
        ...(b.blockCnt ? { blockCnt: b.blockCnt } : {}),
        ...(b.resFlat ? { resFlat: b.resFlat } : {}),
        ...(b.taunt ? { taunt: b.taunt } : {}),
        ...(b.artsPct ? { artsDealtMul: 1 + b.artsPct } : {}),
      }));
      if (b.hpPct) u.hp = ratio * u.s.maxHp;
      for (const shield of snap.shields || []) {
        battle.addBuff(u, { key: 'duelx:shield:' + shield.key, shield: u.s.maxHp * shield.ratio, duration: shield.dur });
      }
    }
  });
}

function installLethal(battle, ps, traps) {
  const pid = ps.playerId;
  const traits = new Map((ps.input.units || []).map((u) => [u.uid, u.duelTraits]));
  const pending = traps.filter((t) => t.mode === 'negate' || t.mode === 'half').slice();
  pending.sort((a, b) => Number(a.mode === 'half') - Number(b.mode === 'half')
    || a.setOrder - b.setOrder || a.entityId - b.entityId);
  (battle.duelLethal ??= new Map()).set(pid, (target) => {
    if (target.kind === 'token') return 1;
    const row = traits.get(target.uid);
    const i = pending.findIndex((t) => (t.targetUid == null || t.targetUid === target.uid)
      && (!t.field || (row?.bonds?.includes(t.field) ?? S.isMember(battle, target, t.field)))
      && (!t.minTier || (row?.tier ?? target.def?.tier ?? 0) >= t.minTier)
      && (!t.hasMaterials || row?.hasMaterials === true));
    if (i < 0) return 1;
    const [trap] = pending.splice(i, 1);
    if (!pending.length) battle.duelLethal.delete(pid);
    return trap.mode === 'negate' ? 0 : 0.5;
  });
}

// Only the two native alchemist kits ask for this adapter. Copies never re-enter it.
function installZones(battle, pid, boosts) {
  const sum = (list, k, cap) => Math.min(cap, list.reduce((n, x) => n + (Number.isFinite(x[k]) ? Math.max(0, x[k]) : 0), 0));
  const applied = new Set();
  const extras = boosts.filter((b) => b.extra === true);
  const used = new Set();
  (battle.duelZones ??= new Map()).set(pid, (unit) => {
    const id = unit.uid ?? unit.id;
    const list = boosts.filter((x) => !x.first || (x.targetUid === id && !applied.has(id)));
    applied.add(id);
    const duration = sum(list, 'durationBonus', 6);
    const power = 1 + sum(list, 'powerPct', 0.5);
    const extra = extras.find((b) => b.targetUid === id) ?? extras.find((b) => b.targetUid == null);
    const copy = !!extra && !used.has(id);
    if (copy) used.add(id);
    return { duration, power, copy, ...(copy && extra.copyRatio ? { copyRatio: extra.copyRatio } : {}) };
  });
}

function installExitZones(battle, pid, traps) {
  let left = traps.length;
  battle.on('tick', () => {
    if (!left) return;
    for (const e of [...battle.enemies]) {
      if (!left || !e.alive || (e.ownerId && e.ownerId !== pid) || !atRouteEnd(e)) continue;
      left--;
      const credit = S.playerOps(battle, pid, { fieldOnly: true })[0] ?? null;
      const x = e.x, y = e.y;
      makeZone(battle, credit ?? e, {
        x, y, radius: 1.5, duration: 6, interval: 1, skill: 'duelx:exit',
        onPulse(b) {
          for (const target of b.foesInRadius(x, y, 1.5, true)) {
            if (!target.alive || target.isFlying || target.s.flags.untargetable) continue;
            b.dealDamage({ source: null, credit, target, amount: 40, type: 'arts', attackType: 'BUFF',
              calculation: 'precomputed', tags: ['dot', 'zone', 'duelx'] });
            if (target.alive) b.applyStatus(target, 'slow', { duration: 1, value: 0.25, source: credit });
          }
        },
      });
    }
  });
}

/**
 * 漏怪触发 (trapLeak): once per armed trap, the first enemy that reaches the end of its FINAL route leg (within
 * `LEAK_RADIUS`) takes `dmg` 法术 damage and an optional slow. `credit` is the player's first deployed operator so a kill still
 * counts as theirs; the damage lands before the leak, so a 60-damage trap that kills the enemy stops the leak outright.
 */
function installTraps(battle, pid, traps, snapshot = {}) {
  const armed = traps.map((trap) => {
    const scale = trap.scale;
    const bonus = scale ? (snapshot[scale.key] ?? 0) * scale.per : 0;
    const dmg = trap.dmg + Math.min(bonus, scale?.cap ?? bonus);
    const slowPct = (snapshot.distinctGraveKazimierz ?? 0) < (trap.minGraveKazimierz ?? 0) ? 0 : trap.slowPct;
    return { ...trap, dmg, slowPct };
  });
  battle.on('tick', () => {
    if (!armed.length) return;
    // a copy: `dealDamage` may remove the enemy from `battle.enemies` as it dies
    for (const e of [...battle.enemies]) {
      if (!armed.length) return;
      if (!e || !e.alive || e.side !== 'enemy' || e.isBoss) continue;
      // a multi-seat field: only the half this player owns answers to its trap
      if (e.ownerId && e.ownerId !== pid) continue;
      if (!atRouteEnd(e)) continue;
      const credit = S.playerOps(battle, pid, { fieldOnly: true })[0] || null;
      while (armed.length && e.alive) {
        const trap = armed.shift();
        if (trap.dmg > 0) battle.dealDamage({ source: null, credit, target: e, amount: trap.dmg, type: 'arts', tags: ['duelx'] });
        if (e.alive && trap.slowPct > 0) {
          battle.applyStatus(e, 'slow', { duration: trap.dur ?? SLOW_SECONDS, source: credit, value: trap.slowPct });
        }
        if (e.alive && trap.stunDur) battle.applyStatus(e, 'stun', { duration: trap.stunDur, source: credit });
      }
    }
  });
}

/** Is `e` on its final move leg and within `LEAK_RADIUS` of that leg's waypoint? */
function atRouteEnd(e) {
  const R = e.route;
  if (!R || !Array.isArray(R.legs)) return false;
  const leg = R.legs[R.legIdx];
  if (!leg || leg.t !== 'move' || leg.final !== true) return false;
  return hypot(leg.c - e.x, leg.r - e.y) <= LEAK_RADIUS;
}
