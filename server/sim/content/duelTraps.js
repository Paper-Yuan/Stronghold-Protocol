// DUEL only. Consume a physical card before running its effect so nested events cannot reuse it.
import { hypot } from '../detmath.js';
import { isDuelMode } from '../../../shared/duel-constants.js';
import { inRange, onField, playerOps } from './support/index.js';
import { makeZone } from './kits/shared/tier1.js';
import { captureLethaniaBirthMode, lethaniaSummon } from './bonds/lethania.js';

const NOTE = 'enemy_9025_aclts';
const CHORUS = 'enemy_9026_acltm';
const GIANT = 'enemy_9024_acsgnt';
const DRAGON = 'enemy_9012_acloon';
const boss = (e) => e.isBoss || e.def?.rank === 'BOSS' || !!e.bossPool;
const elite = (e) => boss(e) || e.def?.rank === 'ELITE';
const distance = (a, b) => hypot(a.x - b.x, a.y - b.y);
const weakFirst = (a, b) => a.hpRatio - b.hpRatio || a.id - b.id;
const tile = (e) => Math.round(e.y) + ':' + Math.round(e.x);
const exitDistance = (e) => {
  const end = e.route?.legs?.findLast((l) => l.final && l.t === 'move');
  return end ? hypot(end.c - e.x, end.r - e.y) : Infinity;
};
const closest = (a, b) => exitDistance(a) - exitDistance(b) || a.id - b.id;

export function installDefenseTraps(b, ps, armed) {
  if (!isDuelMode(b.modeId)) return;
  const pid = ps.playerId;
  const snap = armed.snapshot ?? {};
  const traits = new Map((ps.input.units ?? []).map((u) => [u.uid, u.duelTraits]));
  const info = (u) => traits.get(u.uid) ?? {};
  const member = (u, field) => u.kind === 'op' && (info(u).bonds ?? u.def?.bonds ?? []).includes(field + 'Ship');
  const mine = (u) => u?.ownerId === pid && u.side === 'ally';
  const ops = () => playerOps(b, pid, { fieldOnly: true }).sort(weakFirst);
  const adjacent = (u) => ops().filter((v) => u !== v && distance(u, v) <= 1.01);
  const targetable = (e) => onField(e) && !e.hidden && !e.s.flags.untargetable && !e.s.flags.invulnerable
    && (e.ownerId == null || e.ownerId === pid || b.players.length === 1);
  const foes = () => b.enemies.filter(targetable).sort(closest);
  const around = (u, r = 1) => foes().filter((e) => distance(u, e) <= r);
  const warning = () => foes().filter((e) => exitDistance(e) <= 1.5);
  const shield = (u, key, pct) => b.addBuff(u, { key: 'duel:shield:' + key, shield: u.s.maxHp * pct });
  const boost = (u, key, duration, mods) => b.addBuff(u, { key: 'duel:' + key, duration, mods });
  const status = (u, key, duration, value, source = null) => {
    if (onField(u)) b.applyStatus(u, key, { source, duration, value });
  };
  const heal = (u, ratio) => b.heal({ source: u, target: u, amount: u.s.maxHp * ratio, mode: 'restore' });
  const regen = (u) => {
    for (let i = 1; i <= 6; i++) b.after(i, () => { if (onField(u)) heal(u, 0.05); }, { owner: u });
  };
  const hit = (target, amount, type = 'arts', dot = false) => {
    if (amount > 0 && targetable(target)) b.dealDamage({
      source: null, target, amount, type, credit: ops()[0] ?? null, canDodge: false,
      tags: dot ? ['duelx', 'dot'] : ['duelx'],
    });
  };
  const percent = (e, ratio, type, dot) => {
    const atkFloor = 12 * Math.max(400, ...ops().map((u) => u.s.atk));
    const base = boss(e) ? Math.max(atkFloor, e.s.maxHp * 0.25) : e.s.maxHp;
    hit(e, ratio * base, type, dot);
  };
  const fired = [];
  (b.duelTrapFires ??= new Map()).set(pid, fired);
  const used = new Set();
  const pending = (key) => !used.has(key) && armed.defenseTraps.some((t) => t.key === key);
  function fire(actions) {
    for (const { key, uid } of armed.defenseTraps) {
      if (used.has(key) || !actions[key]) continue;
      used.add(key);
      fired.push(uid);
      actions[key]();
      return true;
    }
    return false;
  }

  const legacy = b.duelLethal?.get(pid);
  (b.duelLethal ??= new Map()).set(pid, (u) => {
    const t = info(u);
    const saved = fire({
      yearEnd: member(u, 'yan') && (() => {
        heal(u, 0.5);
        if (b.allyUnits.some((v) => mine(v) && onField(v) && v.defId === DRAGON)) status(u, 'invulnerable', 3);
      }),
      compensate: t.materials && (() => heal(u, 0.2 * t.materials)),
      pardon: t.revived && (() => {
        shield(u, 'pardon', 0.5);
        boost(u, 'pardon', 6, { aspd: 40 });
      }),
      rest: u.kind === 'token' && (() => {
        heal(u, 1);
        for (const e of around(u)) status(e, 'stun', 3);
      }),
      decoy: member(u, 'siracusa') && (() => {
        status(u, 'stealth', 6);
        heal(u, 0.6);
      }),
      avalanche: member(u, 'kjerag') && (() => {
        for (const e of around(u, 1.5)) status(e, 'freeze', 4);
        shield(u, 'avalanche', 0.35);
      }),
      lastStand: member(u, 'ursus') && t.tier >= 3 && (() => {
        shield(u, 'lastStand', 0.5);
        if (snap.flags > 0) boost(u, 'hold', 6, {});
      }),
      aid: u.kind === 'op' && (() => {
        heal(u, 0.5);
        shield(u, 'aid', 0.35);
      }),
      barricade: member(u, 'stead') && (() => {
        shield(u, 'barricade', 0.4);
        boost(u, 'barricade', 6, { defPct: 0.4 });
      }),
    });
    return saved ? 0 : legacy?.(u) ?? 1;
  });
  b.on('fatal', (c) => {
    if (mine(c.unit) && c.unit.findBuff('duel:hold')) c.prevented = true;
  });
  b.on('hpChanged', ({ target: u, delta }) => {
    if (!mine(u) || u.kind !== 'op' || u.hp <= 0 || u.hpRatio > 0.5 || u.hp - delta <= u.s.maxHp / 2) return;
    fire({
      membrane: info(u).materials && (() => {
        shield(u, 'membrane', 0.4);
        regen(u);
      }),
      warmth: info(u).equipped && (() => {
        shield(u, 'warmth', 0.5);
        boost(u, 'warmth', 8, { defPct: 0.6, blockCnt: 1 });
      }),
      outpost: member(u, 'ursus') && (() => {
        for (const v of snap.flags >= 2 ? [u, ...adjacent(u)] : [u]) {
          shield(v, 'outpost', 0.35);
          boost(v, 'outpost', 8, { dmgTakenMul: 0.65 });
        }
      }),
    });
  });
  b.on('blocked', ({ blocker: u, enemy: e }) => {
    if (!mine(u) || !(u.s.blockCnt > 0)) return;
    if (!info(u).equipped && !member(u, 'victoria')) return;
    if (u.blocking.length !== u.s.blockCnt && !elite(e)) return;
    fire({ fall: () => {
      for (const v of [...u.blocking]) {
        hit(v, 4.5 * Math.max(u.s.def, u.s.atk), 'phys');
        if (snap.distinctBoardEquipment >= 1 || member(u, 'victoria')) status(v, 'stun', 4);
      }
    } });
  });
  b.on('death', ({ unit: u, reason, dying }) => {
    if (!mine(u)) return;
    const knocked = u.kind === 'op' && (reason === 'killed' || dying);
    const free = !b.allyUnits.some((v) => onField(v) && v.tileR === u.tileR && v.tileC === u.tileC);
    const material = knocked && free && info(u).firstMaterial;
    const def = material && pending('echo') && b.data.getChess(material, null);
    fire({
      receipt: knocked && (() => {
        for (const v of adjacent(u)) shield(v, 'receipt', 0.25);
      }),
      embers: knocked && member(u, 'ursus') && (() => {
        for (const e of around(u, 1.8)) {
          hit(e, 4.5 * u.s.atk, 'phys');
          if (snap.flags > 0) status(e, 'stun', 4);
        }
      }),
      echo: def && (() => {
        const token = b.spawnToken(pid, material, u.tileR, u.tileC, { def, stats: def.stats, duration: 15 });
        if (token) shield(token, 'echo', 0.3);
      }),
      reprise: u.defId === NOTE && (() => {
        for (const v of adjacent(u)) shield(v, 'reprise', 0.3);
        const lethaniaKinds = new Set(ops().filter((x) => member(x, 'lethania')).map((x) => x.defId)).size;
        const noteCap = lethaniaKinds >= 3 ? 20 : 10;
        const aliveNotes = b.allyUnits.filter((v) => mine(v) && onField(v) && v.kind === 'token' && (v.defId === NOTE || v.defId === CHORUS)).length;
        const rawNote = b.data.getEnemy?.(NOTE)?.raw;
        if (rawNote && b.grid.walkable(u.tileR, u.tileC) && aliveNotes < noteCap) {
          const token = b.spawnToken(pid, NOTE, u.tileR, u.tileC, { ...lethaniaSummon(NOTE, rawNote), lethaniaPursuit: true, position: { x: u.tileC, y: u.tileR } });
          if (token) captureLethaniaBirthMode(b, token);
        }
      }),
    });
  });

  const returned = new Set();
  b.on('battleStart', () => {
    const back = ops().filter((u) => info(u).returned);
    const special = ops().filter((u) => info(u).special);
    fire({
      amendment: back.length && (() => {
        for (const u of back) {
          boost(u, 'amendment', 12, { aspd: 40 });
          returned.add(u);
        }
      }),
      rotation: special.length >= 1 && (() => {
        for (const u of special) {
          shield(u, 'rotation', 0.25);
          boost(u, 'rotation', 10, { aspd: 20 });
        }
      }),
    });
  });
  b.on('deploy', ({ unit: u }) => {
    if (mine(u) && u.defId === GIANT) fire({ pilgrimage: () => {
      shield(u, 'pilgrimage', 0.5);
      boost(u, 'pilgrimage', 10, { blockCnt: 2, dmgTakenMul: 0.7 });
    } });
  });
  b.on('ammoUsed', ({ unit, left, skill }) => {
    if (mine(unit) && member(unit, 'laterano') && left === 0) fire({ reload: () => {
      skill.addAmmo(4);
      boost(unit, 'reload', 8, { aspd: 35 });
    } });
  });

  let marked, crown;
  const seen = new Set(), attacks = new Set(), sand = new Set();
  const city = armed.supports?.keys.includes('sargonShip_field');
  const heat = armed.supports?.keys.includes('sargonShip_continuous');
  const dwell = new Map();
  let waiting = armed.supports?.sand ?? 0, inspired = false;
  function spread(x, y, caster = null) {
    const { r0, r1, c0, c1 } = b.rect;
    const cells = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      if (caster && !inRange(caster, { side: 'ally', tileR: r, tileC: c })) continue;
      if (b.grid.walkable(r, c) && !sand.has(r + ':' + c)) cells.push({ r, c, d: hypot(c - x, r - y) });
    }
    const p = cells.sort((a, z) => a.d - z.d)[0];
    if (!p) return;
    sand.add(p.r + ':' + p.c);
    b.fx('zone', { x: p.c, y: p.r, r: 0.5, duration: 60 });
  }
  b.on('enemySpawn', ({ enemy }) => {
    if (elite(enemy) && targetable(enemy)) fire({ beacon: () => {
      marked = { enemy, end: b.time + 8 };
    } });
  });
  b.on('hit', ({ source: u, target: e, dmg }) => {
    if (!mine(u) || !dmg.attackId || e.side !== 'enemy' || dmg.tags?.includes('duelx')) return;
    if (returned.delete(u) && u.findBuff('duel:amendment')) status(e, 'fear', 3, undefined, u);
    if (crown?.unit === u && b.time < crown.end && attacks.size < 3 && !attacks.has(dmg.attackId)) {
      attacks.add(dmg.attackId);
      hit(e, u.s.atk * 1.5, 'true');
    }
    if (marked?.enemy === e && b.time < marked.end && member(u, 'yan') && !seen.has(u)) {
      seen.add(u);
      hit(e, u.s.atk * 1.8);
      if (targetable(e)) b.dealElementDamage({ source: null, credit: u, target: e, element: 'burn', amount: u.s.atk * 0.6, tags: ['duelx'] });
    }
  });
  b.on('skillStart', ({ unit: u }) => {
    if (!mine(u)) return;
    if (city && !inspired && member(u, 'sargon')) {
      inspired = true;
      for (const v of ops()) if (member(v, 'sargon')) boost(v, 'city', 8, { aspd: 12 });
      const center = foes().find((e) => inRange(u, e)) ?? u;
      spread(center.x, center.y, u);
    }
    const target = pending('march') && member(u, 'sargon') && foes().find((e) => !e.isFlying && inRange(u, e));
    const inReach = foes().filter((e) => inRange(u, e));
    const priorityTarget = inReach.find(elite) ?? inReach[0];
    fire({
      crown: member(u, 'kazimierz') && (() => { crown = { unit: u, end: b.time + 8 }; }),
      hunt: priorityTarget && member(u, 'kazimierz') && (() => {
        percent(priorityTarget, 0.3, 'true');
        if ((snap.distinctGraveKazimierz ?? 0) >= 3) status(priorityTarget, 'stun', 4);
      }),
      bell: inReach.length && member(u, 'laterano') && (() => {
        percent(priorityTarget, 0.25, 'true');
        if ((snap.ammoSpentThisRound ?? 0) >= 2) for (const v of inReach) percent(v, 0.2);
      }),
      verdict: priorityTarget && member(u, 'siracusa') && (() => {
        status(priorityTarget, 'sluggish', 4);
        percent(priorityTarget, 0.25, 'phys');
        if (armed.bounced) percent(priorityTarget, 0.25, 'true');
      }),
      guard: member(u, 'victoria') && (info(u).equipped || member(u, 'victoria')) && (() => {
        for (const v of [u, ...adjacent(u)]) {
          shield(v, 'guard', 0.25);
          boost(v, 'guard', 10, { defPct: 0.4, aspd: 20 });
        }
      }),
      crosshair: priorityTarget && member(u, 'preci') && (() => {
        percent(priorityTarget, elite(priorityTarget) ? 0.35 : 0.25, 'phys');
      }),
      march: target && (() => {
        let count = 0, x = Math.round(target.x), y = Math.round(target.y);
        const path = target.route?.pts?.slice(target.route.ptIdx) ?? [];
        for (const p of [target, ...path]) {
          const dx = Math.round(p.x), dy = Math.round(p.y);
          for (let guard = 0; guard < 64 && count < 2; guard++) {
            const key = tile({ x, y });
            if (b.grid.walkable(y, x) && !sand.has(key)) {
              sand.add(key);
              count++;
              b.fx('zone', { x, y, r: 0.5, id: u.id, duration: 60 });
            }
            if (x === dx && y === dy) break;
            x += Math.sign(dx - x);
            y += Math.sign(dy - y);
          }
        }
        status(target, 'slow', 6, 0.6);
      }),
    });
  });

  const zones = [];
  function enterZone(z, radius, duration, points = [z], native = true) {
    const inside = (v) => points.some((p) => distance(p, v) <= (z.duelRadius ?? radius));
    zones.push({ until: b.time + duration, inside });
    if (native) fire({ signal: () => {
      for (const v of ops().filter(inside)) {
        shield(v, 'signal', 0.35);
        regen(v);
      }
    } });
  }
  (b.duelAlchemy ??= new Map()).set(pid, enterZone);
  b.on('damageApplying', (c) => {
    if (c.dmg.tags?.includes('dot') && c.target.findBuff('duel:anchor:' + pid)) c.amount *= 1.5;
  });

  const entered = new Set(), pushed = new Set(), frozen = new Set();
  const trails = new Map(), nextSand = new Map();
  function warn(e) {
    if (entered.has(e) || !targetable(e)) return;
    entered.add(e);
    const group = warning();
    const ground = group.filter((v) => !v.isFlying);
    const kinds = new Set(ops().filter((u) => member(u, 'lethania')).map((u) => u.defId)).size;
    fire({
      rampart: () => {
        status(e, 'sluggish', 3);
        for (const v of around(e)) percent(v, snap.yan >= 6 ? 0.4 : 0.2);
      },
      hunt: () => {
        percent(e, 0.3, 'true');
        if ((snap.distinctGraveKazimierz ?? 0) >= 3) status(e, 'stun', 4);
      },
      finale: () => {
        const hits = Math.max(1, Math.min(3, kinds));
        for (const v of group) {
          for (let i = 0; i < hits; i++) percent(v, kinds ? 0.15 : 0.2);
          status(v, 'silence', 5);
        }
      },
      burial: !e.isFlying && (() => {
        for (const v of ground) {
          percent(v, 0.25);
          if ((snap.distinctExcavatedSargon ?? 0) >= 2) {
            status(v, 'bind', 4);
            percent(v, 0.2);
          }
        }
      }),
      verdict: () => {
        status(e, 'sluggish', 4);
        percent(e, 0.25, 'phys');
        if (armed.bounced) percent(e, 0.25, 'true');
      },
      bell: () => {
        percent(e, 0.25, 'true');
        if ((snap.ammoSpentThisRound ?? 0) >= 2) for (const v of group) percent(v, 0.2);
      },
      fog: !e.isFlying && (() => {
        const center = { x: e.x, y: e.y };
        enterZone(center, 1.5, 8, [center], false);
        makeZone(b, ops()[0] ?? e, {
          ...center, radius: 1.5, duration: 8, skill: 'duel:fog',
          onPulse() {
            for (const v of around(center, 1.5)) if (!v.isFlying) {
              status(v, 'slow', 1, 0.5);
              percent(v, 0.05, 'arts', true);
            }
          },
        });
      }),
      delay: () => {
        for (const v of group) {
          status(v, 'sluggish', 2);
          b.after(2, () => status(v, 'slow', 6, 0.6));
        }
      },
      barrage: group.some((v) => elite(v) || v.hpRatio > 0.25) && (() => {
        for (const v of group) percent(v, 0.35);
        b.after(1.5, () => {
          for (const v of group) if (targetable(v)) percent(v, 0.35);
        });
      }),
      snare: () => {
        for (const v of group) {
          percent(v, 0.2, 'phys');
          status(v, 'slow', 3, 0.4);
        }
      },
      crosshair: () => {
        percent(e, elite(e) ? 0.35 : 0.25, 'phys');
      },
      stasis: () => {
        for (const v of group) {
          percent(v, 0.2, 'arts');
          status(v, 'slow', 3, 0.3);
          status(v, 'silence', 3);
        }
      },
      headwind: () => {
        for (const v of group) {
          status(v, 'sluggish', 2);
          status(v, 'slow', 4, 0.6);
        }
      },
      ambush: () => {
        for (const v of group) {
          percent(v, 0.25, 'phys');
          status(v, 'stun', 2);
        }
      },
    });
  }
  // Use actual traversed positions, never teleport through a wall on a curved route.
  function remember(e) {
    let path = trails.get(e);
    if (!path) trails.set(e, path = []);
    if (path.length && distance(path.at(-1), e) < 0.025) return;
    path.push({ x: e.x, y: e.y });
    if (path.length > 100) path.shift();
  }
  function rewind(e) {
    if (pushed.has(e) || e.def?.immune?.has('shift') || e.s.flags.noMove) return false;
    const path = trails.get(e) ?? [];
    let left = 2;
    let pos = { x: e.x, y: e.y };
    for (let i = path.length - 1; i >= 0 && left > 0; i--) {
      const step = distance(pos, path[i]);
      if (!step) continue;
      const k = Math.min(1, left / step);
      pos = { x: pos.x + k * (path[i].x - pos.x), y: pos.y + k * (path[i].y - pos.y) };
      left -= step;
    }
    if (left === 2 || !e.route) return false;
    e.x = pos.x;
    e.y = pos.y;
    e.route.pts = null;
    pushed.add(e);
    return true;
  }
  (b.duelExit ??= []).push((e) => {
    if (!targetable(e)) return false;
    if (exitDistance(e) <= 1.5) warn(e);
    if (!e.alive) return true;
    let stopped = false;
    fire({ alarm: () => {
      if (elite(e)) {
        percent(e, 0.4, 'true');
        if (e.alive) stopped = rewind(e);
      } else if (!e.def?.immune?.has('instantDeath')) hit(e, e.s.maxHp, 'true');
    } });
    return stopped || !e.alive;
  });

  b.on('tick', () => {
    if (armed.supports?.buriedSand && !seen.has('buried') && foes().length) {
      const e = foes()[0];
      spread(e.x, e.y);
      seen.add('buried');
    }
    if (waiting) {
      const end = foes()[0]?.route?.legs?.findLast((l) => l.final && l.t === 'move');
      if (end) while (waiting > 0) { spread(end.c, end.r); waiting--; }
    }
    if (sand.size && !seen.has('strike') && foes().length) {
      seen.add('strike');
      const casters = ps.input.units.filter((x) => x.duelSnapshot?.operators?.includes('sandStrike'));
      for (const u of ops()) if (casters.some((x) => x.uid === u.uid)) for (const e of foes()) {
        if (sand.has(tile(e)) && !e.isFlying) b.dealDamage({ source: u, target: e, type: 'arts', amount: u.s.atk * 1.35, tags: ['duelx'] });
      }
    }
    if (!armed.zoneStop && !sand.size && used.size === armed.defenseTraps.length) return;
    for (const e of foes()) {
      if (pending('alarm')) remember(e);
      if (exitDistance(e) <= 1.5) warn(e);
      else if (!pushed.has(e)) entered.delete(e);
      if (!e.alive) continue;
      if (e.s.flags.freeze) frozen.add(e);
      else if (frozen.delete(e)) fire({ fissure: () => {
        for (const v of around(e)) {
          percent(v, 0.3);
          status(v, 'cold', 6);
        }
      } });
      const sandy = !e.isFlying && sand.has(tile(e));
      if (sandy && armed.sandBind && !seen.has('bind')) { seen.add('bind'); status(e, 'bind', 3); }
      if (armed.zoneStop && !seen.has('zoneStop') && zones.some((z) => z.until > b.time && z.inside(e))) {
        seen.add('zoneStop'); status(e, 'sluggish', 4);
      }
      if (sandy && b.time >= (nextSand.get(e) ?? 0)) {
        nextSand.set(e, b.time + 1);
        const sandDmg = Math.max(30, 0.08 * Math.max(400, ...ops().map((u) => u.s.atk)));
        hit(e, sandDmg, 'arts', true);
        status(e, 'slow', 1, city ? 0.35 : 0.2);
      }
      if (heat) {
        if (!sandy) dwell.delete(e);
        else if (!dwell.has(e)) dwell.set(e, b.time + 5);
        else if (b.time >= dwell.get(e)) {
          dwell.set(e, b.time + 5);
          const heatDmg = Math.max(60, 0.15 * Math.max(400, ...ops().map((u) => u.s.atk)));
          hit(e, heatDmg, 'arts', true);
          status(e, 'bind', 1);
        }
      }
      if (!elite(e) || !e.alive) continue;
      const shooter = pending('volley') && ops().find((u) => member(u, 'laterano') && inRange(u, e));
      if (shooter) fire({ volley: () => {
        boost(e, 'volley', 6, { defPct: -0.4 });
        hit(e, 4 * shooter.s.atk, 'phys');
      } });
      if (e.isFlying || !e.alive) continue;
      if (sandy) fire({ mirage: () => {
        for (const v of around(e)) if (!v.isFlying) {
          status(v, 'bind', 5);
          boost(v, 'mirage', 6, { dmgTakenMul: 1.3 });
        }
      } });
      if (zones.some((z) => z.until > b.time && z.inside(e))) fire({ anchor: () => {
        status(e, 'bind', 5);
        boost(e, 'anchor:' + pid, 8, { resFlat: -20 });
      } });
    }
  });
}
