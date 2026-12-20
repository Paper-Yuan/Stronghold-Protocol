import { isDuelMode } from '../../../shared/duel-constants.js';
import { onField, playerOps, inRange, directMods, passiveBuff } from './support/index.js';
import { hypot } from '../detmath.js';

export function installOperators(b, ps) {
  if (!isDuelMode(b.modeId)) return;
  const pid = ps.playerId;
  const effects = new Map();
  for (const x of ps.input?.units ?? []) if (x.duelSnapshot?.operators?.length) effects.set(x.uid, x.duelSnapshot.operators);
  const ferry = new Set((ps.input?.units ?? []).filter((x) => x.duelHp).map((x) => x.uid));
  if (!effects.size && !ferry.size) return;
  const has = (u, key) => u?.ownerId === pid && u.kind === 'op' && effects.get(u.uid)?.includes(key);
  const used = new Set();
  const team = () => playerOps(b, pid, { fieldOnly: true });
  const equipped = (u) => ps.input.units.some((x) => x.uid === u.uid && (x.items?.length || x.duelTraits?.equipped));
  const once = (key) => {
    if (used.has(key)) return false;
    used.add(key);
    return true;
  };
  const exit = (e) => {
    const end = e.route?.legs?.findLast((l) => l.final && l.t === 'move');
    return end ? hypot(end.c - e.x, end.r - e.y) : Infinity;
  };
  const heals = new Map();
  const hit = (u, target, amount, type) => b.dealDamage({ source: u, target, amount, type, canDodge: false, tags: ['duelx'] });
  const converting = new Set();
  const slowed = new Set();
  const near = (u) => team().filter((v) => u !== v && hypot(v.x - u.x, v.y - u.y) <= 1.01);
  const buff = (v, key, mods, duration) => b.addBuff(v, { key: 'duelx:' + key, mods, duration });
  const drain = (u, n) => { if (onField(u)) u.hp = Math.max(1, u.hp * (1 - n)); };
  let slow = 0;
  b.on('battleStart', () => {
    for (const u of b.allyUnits) if (u.ownerId === pid && u.kind === 'token' && ferry.has(u.uid)) {
      passiveBuff(b, u, 'duelx:ferry', directMods({ hp: 0.28 }));
    }
    for (const u of team()) {
      if (has(u, 'soloRow') && !team().some((v) => v !== u && v.y === u.y)) passiveBuff(b, u, 'duelx:soloRow', directMods({ atk: 0.22 }));
      if (has(u, 'alone') && !near(u).length) passiveBuff(b, u, 'duelx:alone', directMods({ hp: 0.38, atk: 0.2 }));
      if (has(u, 'gearBlood')) drain(u, 0.15);
      if (has(u, 'payLife')) { drain(u, 0.3); passiveBuff(b, u, 'duelx:payLife', directMods({ atk: 0.28 })); }
      if (has(u, 'payBoost')) { drain(u, 0.1); passiveBuff(b, u, 'duelx:payBoost', directMods({ atk: 0.22 })); }
      if (has(u, 'globalSlow')) slow = 0.3;
      if (has(u, 'bounceSlow')) slow = Math.max(slow, 0.15);
      for (const v of near(u)) {
        if (has(u, 'nearAtk')) passiveBuff(b, v, 'duelx:nearAtk', directMods({ atk: 0.13 }));
        for (const [k, ratio] of [['gearNear', 0.11], ['trapShield', 0.28]]) if (has(u, k)) {
          b.addBuff(v, { key: 'duelx:' + k, shield: v.s.maxHp * ratio });
        }
      }
      if (has(u, 'regenTeam') && once('regenTeam')) for (let i = 1; i <= 8; i++) b.after(i, () => {
        for (const v of team()) b.heal({ source: u, target: v, amount: v.s.maxHp * 0.01, mode: 'restore' });
      });
      if (has(u, 'gearSp') && once('gearSp')) for (const v of team()) v.skill?.gainSp(3, 'duelx');
    }
  });
  b.on('enemySpawn', ({ enemy: e }) => {
    if (slow && onField(e) && !slowed.has(e) && (e.ownerId == null || e.ownerId === pid || b.players.length === 1)) {
      b.applyStatus(e, 'slow', { duration: 6, value: slow });
      slowed.add(e);
    }
  });
  b.on('tick', () => {
    if (slow) for (const e of b.enemies) {
      if (!onField(e) || slowed.has(e) || (e.ownerId != null && e.ownerId !== pid && b.players.length > 1)) continue;
      b.applyStatus(e, 'slow', { duration: 6, value: slow });
      slowed.add(e);
    }
    if (used.has('opening')) return;
    const enemies = b.enemies.filter((e) => onField(e) && !e.hidden && !e.s.flags.untargetable &&
      (e.ownerId == null || e.ownerId === pid || b.players.length === 1));
    if (!enemies.length) return;
    used.add('opening');
    for (const u of team()) {
      if (has(u, 'extraBlock')) buff(u, 'extraBlock', { blockCnt: 1 }, 15);
      if (has(u, 'artsPower')) buff(u, 'artsPower', { artsDealtMul: 1.34 }, 18);
      if (has(u, 'tributeSelf')) {
        buff(u, 'tributeSelf', { artsDealtMul: 1.45 }, 12);
        b.after(12, () => drain(u, 0.5), { owner: u });
      }
      if (has(u, 'range')) b.addBuff(u, { key: 'duelx:range', duration: 15, mods: { rangeExtend: 1 } });
      for (const v of near(u)) {
        if (has(u, 'element')) buff(v, 'element', { elemTakenMul: 0.7 }, 12);
        if (has(u, 'nearRes')) buff(v, 'nearRes', { artsTakenMul: 0.78 }, 15);
        if (has(u, 'rowGear') && team().some((x) => x.y === u.y && equipped(x))) buff(v, 'rowGear', { aspd: 14 }, 12);
      }
      if (has(u, 'threeFields')) for (const v of team()) buff(v, 'threeFields', { aspd: 15 }, 15);
      if (has(u, 'spellAura')) for (const v of team()) if (inRange(u, v)) buff(v, 'spellAura', directMods({ atk: 0.17 }), 15);
      if (has(u, 'gearRush')) for (const v of team().filter(equipped)) {
        b.addBuff(v, { key: 'duelx:rush', duration: 18, mods: { aspd: 28 } });
      }
      if (has(u, 'rowArts')) {
        const row = team().filter((v) => v.y === u.y);
        if (row.length > 1) for (const v of row) b.addBuff(v, { key: 'duelx:row', duration: 15, mods: { artsDealtMul: 1.17 } });
      }
    }
    for (const u of playerOps(b, pid, { fieldOnly: true })) {
      const distance = (e) => hypot(e.x - u.x, e.y - u.y);
      const sorted = enemies.filter(onField).sort((a, c) => distance(a) - distance(c) || a.id - c.id);
      if (!sorted.length) continue;
      const far = sorted.at(-1);
      const closest = [...sorted].sort((a, c) => exit(a) - exit(c) || a.id - c.id);
      if (has(u, 'icePair')) for (const e of closest.slice(0, 2)) b.applyStatus(e, 'freeze', { source: u, duration: 2 });
      if (has(u, 'exileCold')) b.applyStatus(closest[0], 'freeze', { source: u, duration: 3 });
      if (has(u, 'moveSlow')) b.applyStatus(closest[0], 'slow', { source: u, duration: 6, value: 0.3 });
      if (has(u, 'fright')) b.applyStatus(closest[0], 'fear', { source: u, duration: 2 });
      if (has(u, 'trapBack')) hit(u, closest[0], Math.max(110, u.s.atk * 0.8), 'arts');
      if (has(u, 'farBlast')) hit(u, far, u.s.atk * 1.7, 'arts');
      if (has(u, 'doubleFlag')) for (const e of closest.slice(0, 3)) hit(u, e, u.s.atk * 2.25, 'arts');
      if (has(u, 'gearCannon')) for (const e of sorted) {
        if (Math.max(Math.abs(e.x - far.x), Math.abs(e.y - far.y)) <= 1) hit(u, e, u.s.atk * 1.8, 'phys');
      }
      if (has(u, 'farPhysical')) b.applyStatus(far, 'physFragile', { source: u, duration: 8, value: 0.13 });
      if (has(u, 'farStun')) for (const e of sorted.slice(-2)) b.applyStatus(e, 'stun', { source: u, duration: 2 });
      if (has(u, 'silence')) b.applyStatus(sorted[0], 'silence', { source: u, duration: 5 });
      if (has(u, 'wolfSlow')) for (const e of [...sorted].sort((a, c) => exit(a) - exit(c) || a.id - c.id).slice(0, 3)) {
        b.applyStatus(e, 'sluggish', { source: u, duration: 4 });
      }
      if (has(u, 'slow')) for (const e of sorted.slice(0, 2)) b.applyStatus(e, 'slow', { source: u, duration: 5, value: 0.4 });
      if (has(u, 'burst')) for (const e of sorted.slice(0, 3)) hit(u, e, u.s.atk * 2.05, 'arts');
    }
  });
  b.on('fatal', (c) => {
    if (!c.prevented && has(c.unit, 'prevent') && once('prevent')) { c.prevented = true; c.unit.hp = 1; }
  }, { priority: -110 });
  b.on('skillEnd', ({ unit }) => converting.delete(unit));
  b.on('damageCalculate', ({ source, dmg }) => {
    if (dmg.type === 'arts' && converting.has(source)) dmg.type = 'true';
  });
  b.on('damageApplying', (c) => {
    if (has(c.target, 'halfGuard') && c.target.hpRatio < 0.5) c.amount *= 0.8;
    if (has(c.source, 'firstStrong') && c.target.side === 'enemy' && (c.dmg?.isAttack || c.dmg?.attackId)
      && !c.dmg.tags?.includes('duelx') && once('firstStrong')) c.amount *= 1.88;
  });
  b.on('damaged', ({ source, credit, target, dmg, amount }) => {
    if (has(target, 'frontHeal') && target.hp > 0 && target.hpRatio <= 0.5 && once('frontHeal')) {
      b.heal({ source: target, target, amount: target.s.maxHp * 0.22, mode: 'restore' });
    }
    if (target.ownerId === pid && target.kind === 'op' && target.hp > 0 && target.hpRatio <= 0.5 && equipped(target)) {
      const healer = team().find((x) => has(x, 'gearHeal'));
      if (healer && once('gearHeal' + target.uid)) b.heal({ source: healer, target, amount: healer.s.atk * 0.9 });
    }
    const u = source ?? credit;
    if (target.side !== 'enemy' || !(amount > 0) || !(dmg?.isAttack || dmg?.attackId) || dmg.tags?.includes('duelx')) return;
    if (has(u, 'lift') && once('lift')) b.applyStatus(target, 'levitate', { source: u, duration: 2 });
    if (has(u, 'firstPhys') && once('firstPhys') && onField(target)) hit(u, target, u.s.atk * 0.44, 'phys');
    if (has(u, 'crewHit') && once('crewHit') && onField(target)) hit(u, target, u.s.atk * 0.9, 'arts');
    if (has(u, 'poison') && once('poison:' + u.uid)) for (let i = 1; i <= 6; i++) b.after(i, () => {
      if (onField(target)) b.dealDamage({ source: u, target, amount: Math.max(33, u.s.atk * 0.12), type: 'arts', tags: ['duelx', 'dot'], canDodge: false });
    });
    if ((has(u, 'splash') || has(u, 'smallSplash')) && once('splash' + u.uid)) for (const e of b.enemies) {
      if (e !== target && onField(e) && e.ownerId === target.ownerId && hypot(e.x - target.x, e.y - target.y) <= 1.01) {
        hit(u, e, u.s.atk * (has(u, 'splash') ? 1.35 : 0.55), 'phys');
      }
    }
    if (has(u, 'weaken') && once('weaken')) b.addBuff(target, { key: 'duelx:weaken', duration: 6, mods: { atkMul: 0.78 } });
    if (has(u, 'firstSlow') && once('firstSlow')) b.applyStatus(target, 'slow', { source: u, duration: 4, value: 0.4 });
    if (u?.ownerId === pid && equipped(u) && team().some((v) => has(v, 'gearStrike')) && once('gearStrike' + u.uid) && onField(target)) {
      hit(u, target, u.s.atk * 0.68, 'phys');
    }
    if (has(u, 'firstTrue') && !used.has('firstTrue')) {
      used.add('firstTrue');
      if (onField(target)) hit(u, target, u.s.atk * 1.7, 'true');
    }
  });
  b.on('skillStart', ({ unit, skill }) => {
    if (has(unit, 'convertArts') && once('convertArts')) converting.add(unit);
    if (skill?.kind === 'ammo' && skill.ammoLeft > 0 && (has(unit, 'magazine') || has(unit, 'bigMagazine')) && once('load' + unit.uid)) {
      const rate = (has(unit, 'magazine') ? 0.3 : 0) + (has(unit, 'bigMagazine') ? 0.55 : 0);
      skill.ammoLeft = Math.floor(skill.ammoLeft * (1 + rate) + 1e-9);
    }
    if (has(unit, 'skillHeal') && (heals.get(unit.uid) ?? 0) < 2) {
      heals.set(unit.uid, (heals.get(unit.uid) ?? 0) + 1);
      b.heal({ source: unit, target: unit, amount: unit.s.maxHp * 0.22 });
    }
  });
}
