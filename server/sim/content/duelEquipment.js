import { isDuelMode } from '../../../shared/duel-constants.js';
import { inRange, onField, playerOps } from './support/index.js';
import { hypot } from '../detmath.js';

export function installEquipment(b, ps) {
  if (!isDuelMode(b.modeId)) return;
  const pid = ps.playerId;
  const gear = new Map();
  for (const u of ps.input?.units ?? []) if (u.duelSnapshot?.gear?.length) gear.set(u.uid, u.duelSnapshot.gear);
  const grenade = ps.input?.duelCombat?.grenade;
  if (!gear.size && !grenade) return;
  const used = new Set();
  const ready = (u, k, key = k) => u?.ownerId === pid && u.kind === 'op' && gear.get(u.uid)?.includes(k)
    && !used.has(key) && used.add(key);
  const heal = (u) => b.heal({ source: u, target: u, amount: u.s.maxHp * 0.2 });
  const hit = (source, target, amount, type, dot = false) => {
    if (onField(target)) b.dealDamage({
      source, target, amount, type,
      credit: source ?? playerOps(b, pid, { fieldOnly: true })[0] ?? null,
      tags: dot ? ['duelx', 'dot'] : ['duelx'], canDodge: false,
    });
  };
  if ([...gear.values()].some((keys) => keys.some((k) => k === 'immortal' || k === 'hammerSturdy' || k === 'm3Cocoon'))) {
    b.on('fatal', (ctx) => {
      if (ctx.prevented) return;
      if (ready(ctx.unit, 'immortal')) {
        ctx.unit.hp = 1;
        ctx.prevented = true;
        (b.duelImmortalSpent ??= new Set()).add(pid);
      } else if (ready(ctx.unit, 'm3Cocoon')) {
        ctx.unit.hp = Math.max(1, ctx.unit.s.maxHp * 0.5);
        ctx.prevented = true;
        (b.duelImmortalSpent ??= new Set()).add(pid);
      } else if (ready(ctx.unit, 'hammerSturdy')) {
        ctx.unit.hp = 1;
        ctx.prevented = true;
      }
    }, { priority: -100 });
  }
  const hasPeriodic = [...gear.values()].some((keys) => keys.some((k) => k === 'solvent' || k === 'tonic' || k === 'leechHeart'));
  if (hasPeriodic) {
    b.every(1, () => {
      for (const u of playerOps(b, pid, { fieldOnly: true })) {
        const list = gear.get(u.uid);
        if (!list) continue;
        if (list.includes('tonic')) b.heal({ source: u, target: u, amount: 75 });
        if (list.includes('solvent') && u.hp > 1) u.hp = Math.max(1, u.hp - 60);
        if (list.includes('leechHeart') && u.hp > 1) u.hp = Math.max(1, u.hp - u.s.maxHp * 0.01);
      }
    });
  }
  const accelStacks = new Map();
  b.on('battleStart', () => {
    for (const u of playerOps(b, pid, { fieldOnly: true })) {
      if (ready(u, 'watch', 'watch:' + u.uid)) u.skill?.gainSp(4, 'duelx');
    }
  });
  // [ASSUMED] Resolve once on the first populated frame.
  b.on('tick', () => {
    const foes = b.enemies.filter((e) => onField(e) && (e.ownerId == null || e.ownerId === pid || b.players.length === 1));
    if (!foes.length) return;
    if (!used.has('rationTick')) {
      used.add('rationTick');
      for (const u of playerOps(b, pid, { fieldOnly: true })) {
        if (ready(u, 'ration')) b.addBuff(u, { key: 'duelx:ration', duration: 12, mods: { aspd: 20 } });
      }
    }
    if (!grenade || used.has('grenade')) return;
    const distance = (e) => {
      const end = e.route?.legs?.findLast((l) => l.final && l.t === 'move');
      return end ? hypot(end.c - e.x, end.r - e.y) : Infinity;
    };
    used.add('grenade');
    const first = foes.sort((a, c) => distance(a) - distance(c) || a.id - c.id)[0];
    const atkFloor = Math.max(90, ...playerOps(b, pid, { fieldOnly: true }).map((u) => u.s.atk));
    for (const e of foes) if (Math.max(Math.abs(Math.round(e.x) - Math.round(first.x)),
      Math.abs(Math.round(e.y) - Math.round(first.y))) <= 1) hit(null, e, atkFloor, 'phys');
  });
  b.on('skillStart', ({ unit }) => {
    const hasOtherEquipped = playerOps(b, pid, { fieldOnly: true }).some((v) => v !== unit && (gear.has(v.uid)
      || ps.input?.units?.some((x) => x.uid === v.uid && (x.items?.length || x.duelTraits?.equipped))));
    if (hasOtherEquipped && ready(unit, 'steam')) heal(unit);
    if (ready(unit, 'multiDose')) b.addBuff(unit, { key: 'duelx:multiDose', duration: 10, mods: { atkPct: 0.15 } });
    if (ready(unit, 'shieldDrone')) b.addBuff(unit, { key: 'duelx:shieldDrone', shield: unit.s.maxHp * 0.15 });
  });
  b.on('ammoUsed', ({ unit, left, skill }) => {
    if (left === 0 && ready(unit, 'reload')) skill.addAmmo(2);
  });
  b.on('damaged', ({ source, credit, target, dmg, amount }) => {
    if (!(amount > 0)) return;
    if (target.alive && target.hp > 0 && target.hpRatio < 0.4 && ready(target, 'kit')) heal(target);
    if (target.alive && ready(target, 'camo')) b.applyStatus(target, 'stealth', { duration: 15, source: target });
    const u = source ?? credit;
    if (target.side !== 'enemy' || !(dmg?.isAttack || dmg?.attackId) || dmg.tags?.includes('duelx') || u?.ownerId !== pid) return;
    if (ready(u, 'wake')) for (let i = 1; i <= 6; i++) b.after(i, () => hit(u, target, Math.max(25, u.s.atk * 0.1), 'arts', true));
    if (ready(u, 'tear') && onField(target)) b.applyStatus(target, 'freeze', { duration: 2, source: u });
    if (ready(u, 'hammerTremor') && onField(target)) b.applyStatus(target, 'sluggish', { duration: 2, source: u });
    if (ready(u, 'hammerBurn') && onField(target)) b.dealElementDamage({ source: u, target, element: 'burn', amount: u.s.atk * 0.1, tags: ['duelx'] });
    if (ready(u, 'enforcerBaton') && onField(target)) b.applyStatus(target, 'stun', { duration: 1, source: u });
    if (ready(u, 'kineticXbow')) hit(u, target, u.s.atk * 0.3, 'phys');
    if (ready(u, 'hammerVolt') && onField(target)) b.applyStatus(target, 'stun', { duration: 1.5, source: u });
    if (ready(u, 'enforcerGas') && onField(target)) b.applyStatus(target, 'slow', { duration: 3, value: 0.3, source: u });
    if (ready(u, 'hammerUlt')) hit(u, target, u.s.atk * 1.2, 'true');
    if (ready(u, 'tearGas') && onField(target)) b.applyStatus(target, 'stun', { duration: 1.5, source: u });
    const list = gear.get(u.uid);
    if (list?.includes('leechBeak')) b.heal({ source: u, target: u, amount: amount * 0.05 });
    if (list?.includes('dormantProgeny')) b.heal({ source: u, target: u, amount: u.s.maxHp * 0.02 });
    const step = (list?.includes('kineticAccel') ? 2 : 0) + (list?.includes('finiteAccel') ? 1 : 0);
    if (step) {
      const next = Math.min(60, (accelStacks.get(u.uid) || 0) + step);
      accelStacks.set(u.uid, next);
      b.addBuff(u, { key: 'duelx:accel', mods: { aspd: next }, refresh: 'replace' });
    }
    if (dmg.isSkill && ready(u, 'code', 'code:' + u.uid)) hit(u, target, u.s.atk * 0.8, 'true');
    if (list?.includes('scope') && inRange(u, target)) {
      const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) =>
        !inRange(u, { side: 'ally', tileR: Math.round(target.y) + dr, tileC: Math.round(target.x) + dc }));
      if (edge && ready(u, 'scope')) hit(u, target, u.s.atk * 0.6, 'phys');
    }
  });
}
