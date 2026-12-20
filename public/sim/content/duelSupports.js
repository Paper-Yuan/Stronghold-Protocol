// Only installed from the DUEL content hook. Every closure belongs to one seat and one battle.
import { isDuelMode } from '../../../shared/duel-constants.js';
import { hypot } from '../detmath.js';
import { reviveNow } from './items/battle.js';
import { giantKit } from './bonds/regulation.js';
import { captureLethaniaBirthMode, lethaniaSummon } from './bonds/lethania.js';
import { directMods, onField, passiveBuff, playerOps } from './support/index.js';

const note = 'enemy_9025_aclts';
const chorus = 'enemy_9026_acltm';
const giant = 'enemy_9024_acsgnt';

export function installSupports(b, ps, armed) {
  if (!isDuelMode(b.modeId)) return;
  const pid = ps.playerId;
  const s = armed.supports;
  const snap = armed.snapshot ?? {};
  const keys = new Set(s.keys);
  const field = (name) => keys.has(name + 'Ship_field');
  const pact = (name) => keys.has(name + 'Ship_continuous');
  const meta = new Map(ps.input.units.map((x) => [x.uid, x.duelTraits]));
  const mine = (u) => u?.side === 'ally' && u.ownerId === pid;
  const info = (u) => meta.get(u.uid) ?? {};
  const member = (u, name) => mine(u) && u.kind === 'op' && (info(u).bonds ?? u.def.bonds ?? []).includes(name + 'Ship');
  const ops = () => playerOps(b, pid, { fieldOnly: true });
  const foe = (e) => e?.side === 'enemy' && (e.ownerId == null || e.ownerId === pid || b.players.length === 1);
  const used = new Set();
  const once = (key) => !used.has(key) && used.add(key);
  const strike = (u, target, amount, type = 'arts', dot = false) => {
    if (onField(target)) b.dealDamage({ source: u, target, type, amount, canDodge: false,
      tags: dot ? ['duelx', 'dot'] : ['duelx'] });
  };
  const marks = new Map();
  const spent = snap.ammoSpentThisRound ?? 0;
  const grant = (u) => {
    if (!mine(u)) return;
    const m = info(u);
    const plus = (key, stats, extra) => passiveBuff(b, u, 'duelx:' + key, directMods(stats, extra));
    if (field('egir') && member(u, 'egir') && m.materials) {
      const base = s.material?.host === u.uid ? b.data.getChess(s.material.id, null)?.stats : null;
      plus('egir', { hp: m.materials * 0.05, def: m.materials * 0.05 },
        base ? { atkFinal: base.atk, blockCnt: base.blockCnt ?? 0 } : {});
    }
    if (field('victoria') && member(u, 'victoria') && m.equipment) plus('victoria', { atk: m.equipment * 0.1 });
    if (field('laterano') && member(u, 'laterano') && spent) plus('laterano', { atk: spent * 0.04 });
    if (field('iberia') && m.crew) plus('iberia', { atk: 0.12 });
    if (field('ursus') && member(u, 'ursus') && s.flags) plus('ursus', { atk: s.flags * 0.06, hp: s.flags * 0.06 });
    if (field('lethania') && (member(u, 'lethania') || [note, chorus].includes(u.defId))) plus('lethania', { atk: 0.1 });
    if (field('kazimierz') && member(u, 'kazimierz')) {
      plus('kazimierz', { atk: Math.min(4, s.names ?? 0) * 0.05 });
      marks.set(u, b.time + 10);
    }
    if (field('siracusa') && member(u, 'siracusa')) {
      b.addBuff(u, { key: 'duelx:veil', duration: 12, mods: { aspd: 25 } });
      b.applyStatus(u, 'stealth', { source: u, duration: 12 });
    }
  };
  const summon = (id, r, c) => {
    const raw = b.data.getEnemy?.(id)?.raw;
    if (!raw || !b.grid.inRect(r, c)) return;
    if (id === giant) {
      // 冰巨像：独立占格且不占用莱塔尼亚小节/乐部名额，亦不挂载 lethaniaPursuit
      const coreTokens = b.allyUnits.filter((u) => mine(u) && u.kind === 'token' && onField(u) && u.defId !== note && u.defId !== chorus).length;
      if (coreTokens >= 3) return;
      if (!b.grid.canStand(r, c) || b.unitAt(r, c) || b.allyUnits.some((v) => onField(v) && v.tileR === r && v.tileC === c)) return;
      const opts = {
        def: { ...raw, id, profession: 'CASTER', attackKind: 'ranged', dmgType: 'arts', canHitFly: true, rangeGrid: [[0, 0]] },
        stats: { ...raw.stats, blockCnt: raw.talents?.bb?.['BlockEnemy.block_cnt'] ?? raw.stats.blockCnt },
        kit: giantKit(raw), anySource: true,
      };
      return b.spawnToken(pid, id, r, c, { ...opts, position: { x: c, y: r } });
    }
    // 卫戍官方莱塔尼亚规则：小节/乐部为追击衍生物，独立上限（基础 10，3 种以上莱塔尼亚干员时 20），允许与友方/其他追击物同格
    const lethaniaKinds = new Set(ops().filter((x) => member(x, 'lethania')).map((x) => x.defId)).size;
    const noteCap = lethaniaKinds >= 3 ? 20 : 10;
    const aliveNotes = b.allyUnits.filter((u) => mine(u) && u.kind === 'token' && onField(u) && (u.defId === note || u.defId === chorus)).length;
    if (aliveNotes >= noteCap || !b.grid.walkable(r, c)) return;
    const token = b.spawnToken(pid, id, r, c, { ...lethaniaSummon(id, raw), lethaniaPursuit: true, position: { x: c, y: r } });
    if (token && id === note) captureLethaniaBirthMode(b, token);
    return token;
  };
  b.on('deploy', ({ unit }) => grant(unit));
  b.on('battleStart', () => {
    for (const u of ops()) grant(u);
    if (s.chorusTile) {
      const token = summon(chorus, s.chorusTile.row, s.chorusTile.col + (ps.input.colOffset ?? 0));
      if (token && s.chorusTile.duelHp) passiveBuff(b, token, 'duelx:ferry', directMods({ hp: 0.28 }));
    }
    for (const t of s.notes ?? []) {
      const token = summon(note, t.row, t.col + (ps.input.colOffset ?? 0));
      if (token && t.duelHp) passiveBuff(b, token, 'duelx:ferry', directMods({ hp: 0.28 }));
      if (token && t.healing) {
        b.addBuff(token, { key: 'duelx:noteHeal', shield: token.s.maxHp * 0.34 });
        b.after(5, () => {
          if (!onField(token)) return;
          for (const u of ops()) if (hypot(u.x - token.x, u.y - token.y) <= 1.01) {
            b.heal({ source: token, target: u, amount: u.s.maxHp * 0.15 });
          }
        });
      }
      if (token && t.shield) b.addBuff(token, { key: 'duelx:drum', shield: token.s.maxHp * 0.2 });
    }
    if (field('kjerag') && s.giant) {
      const { r0, r1, c0, c1 } = b.rect;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        if (summon(giant, r, c)) return;
      }
    }
  });
  b.on('skillStart', ({ unit, skill }) => {
    if (field('kazimierz') && member(unit, 'kazimierz')) marks.set(unit, b.time + 10);
    if (field('laterano') && member(unit, 'laterano') && skill?.kind === 'ammo' && skill.ammoLeft > 0 && once('ammo:' + unit.id)) {
      skill.ammoLeft = Math.floor(skill.ammoLeft * (1 + spent * 0.05) + 1e-9);
    }
  }, -10);
  b.on('damageApplying', (c) => {
    const u = c.source, e = c.target;
    if (!mine(u) || !foe(e)) return;
    if (field('victoria') && member(u, 'victoria') && info(u).equipped) c.amount *= 1.1;
    if (field('kjerag') && member(u, 'kjerag') && (e.s.flags.cold || e.s.flags.freeze)) c.amount *= 1.25;
    if (field('kazimierz') && member(u, 'kazimierz') && b.time < 10) c.amount *= 1 + 0.03 * Math.min(5, snap.distinctGraveKazimierz ?? 0);
  });
  b.on('hit', ({ source: u, target: e, dmg }) => {
    if (!mine(u) || !foe(e) || !dmg.attackId || dmg.tags?.includes('duelx')) return;
    if (marks.get(u) > b.time) {
      marks.delete(u);
      strike(u, e, u.s.atk * 0.55, 'true');
    }
    if (field('siracusa') && member(u, 'siracusa') && u.s.flags.stealth && once('fear')) {
      strike(u, e, Math.max(100, u.s.atk * 0.5), 'true');
      if (onField(e)) b.applyStatus(e, 'fear', { duration: 3, source: u });
    }
  });
  const trails = new Map();
  b.on('damaged', ({ source, credit, target: e, dmg, amount }) => {
    const u = source ?? credit;
    if (!mine(u) || !foe(e) || !(amount > 0) || !dmg || dmg.tags?.includes('duelx')) return;
    const zone = dmg.tags?.includes('alchemy') || dmg.tags?.includes('mySea') || (dmg.tags?.includes('zone') && /hbound|thorn2/.test(u.defId));
    if (zone && pact('iberia') && once('splash')) {
      const v = b.enemies.filter((x) => x !== e && foe(x) && onField(x) && hypot(x.x - e.x, x.y - e.y) <= 1.01)
        .sort((a, z) => a.id - z.id)[0];
      if (v) strike(u, v, u.s.atk);
    }
    if (field('iberia') && member(u, 'iberia') && !dmg.tags?.includes('dot') && !zone && !trails.has(e)) {
      trails.set(e, { u, next: b.time + 1, left: 10 });
      b.applyStatus(e, 'slow', { duration: 10, value: 0.2, source: u });
    }
  });
  if (field('ursus')) {
    (b.duelDeferred ??= new Map()).set(pid, (u, source, amount) => {
      if (!member(u, 'ursus')) return amount;
      for (let i = 1; i <= 10; i++) b.after(i, () => {
        if (onField(u) && (!source || source.alive)) b.dealHPLose({ source, target: u, amount: amount * 0.02 });
      }, { owner: u });
      return amount * 0.8;
    });
  }
  b.on('death', (c) => {
    const u = c.unit;
    if (foe(u) && c.reason === 'killed' && field('lethania') && once('music')) {
      const id = s.chorus && new Set(ops().filter((x) => member(x, 'lethania')).map((x) => x.defId)).size >= 3 ? chorus : note;
      for (const [dr, dc] of [[-1, 0], [0, -1], [0, 1], [1, 0]]) {
        if (summon(id, Math.round(u.y) + dr, Math.round(u.x) + dc)) break;
      }
    }
    if (!mine(u) || u.kind !== 'op' || c.reason !== 'killed' || c.revivedBy) return;
    if (pact('egir') && member(u, 'egir') && info(u).hasMaterials && !used.has('revive') && reviveNow(b, c, 'duelx:egir')) {
      used.add('revive');
      u.hp = u.s.maxHp * 0.5;
      return;
    }
    const replacement = s.substitutes?.[u.uid];
    if (pact('kazimierz') && member(u, 'kazimierz') && replacement && b.grid.walkable(u.tileR, u.tileC) && once('knight')) {
      const def = b.data.getChess(replacement, null);
      if (def) b.spawnToken(pid, replacement, u.tileR, u.tileC, { def, stats: def.stats });
    }
    if (pact('lethania') && once('note')) summon(note, u.tileR, u.tileC);
  }, 11);
  let cold = 10, block = 1;
  b.on('tick', () => {
    if (field('lethania')) {
      const active = b.allyUnits.some((u) => mine(u) && u.defId === chorus && onField(u));
      for (const u of ops()) if (member(u, 'lethania') && !!u.findBuff('duelx:chorus') !== active) {
        if (active) b.addBuff(u, { key: 'duelx:chorus', mods: { aspd: 20 } });
        else b.removeBuff(u, 'duelx:chorus');
      }
    }
    if (pact('kjerag') && b.time >= cold) {
      cold += 15;
      for (const e of b.enemies) if (foe(e) && onField(e)) b.applyStatus(e, 'cold', { duration: 5, source: null });
    }
    if (pact('ursus') && b.time >= block) {
      block++;
      for (const u of ops()) if (member(u, 'ursus')) for (const e of [...u.blocking]) strike(u, e, u.s.atk * 0.15, 'phys', true);
    }
    for (const [e, trail] of trails) {
      if (!onField(e)) trails.delete(e);
      else if (b.time >= trail.next) {
        trail.next++;
        strike(trail.u, e, trail.u.s.atk * 0.1, 'arts', true);
        if (--trail.left === 0) trails.delete(e);
      }
    }
  });
}
