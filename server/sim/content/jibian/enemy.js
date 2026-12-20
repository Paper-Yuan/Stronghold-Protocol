import { GEO } from '../../../../shared/constants.js';
import { P } from './cash.js';
import { playerOps } from '../support/index.js';

/** 寒冷 or 冻结 (the engine's own status flags). */
const chilled = (u) => !!u && !!(u.s && u.s.flags && (u.s.flags.cold || u.s.flags.freeze));

/** 目标是不是站在 `u` 自己的攻击范围格子里（不含技能/内容额外加的那些格）—— 假想敌的"范围外"判定。 */
function inBaseRange(u, t) {
  if (!u || !t || !Number.isInteger(t.tileR) || !Number.isInteger(t.tileC)) return false;
  const keys = u.baseRangeKeys;
  if (!Array.isArray(keys)) return false;
  return keys.includes(t.tileR * GEO.COLS + t.tileC);
}

/** The player a spawned enemy belongs to, else null. */
function enemyOwner(battle, e) {
  if (!e) return null;
  if (e.ownerId != null) return e.ownerId;
  const players = (battle && battle.players) || [];
  return players.length === 1 ? players[0].playerId : null;
}

export function installEnemyAuras(battle, picks, count, has) {
  // ---- 1b. 腐蚀（owner 2026-10-16）: 被阻挡的敌方单位每秒失去 4% 当前防御/法抗。
  if (has('jibian_fushi')) {
    const seen = new WeakSet();
    battle.every(0.5, () => {
      for (const e of battle.enemies) {
        if (!e || !e.alive) continue;
        if (!e.blockedBy) {
          if (e.findBuff && e.findBuff(P + 'jibian_fushi:mod')) battle.removeBuff(e, P + 'jibian_fushi:mod');
          continue;
        }
        if (seen.has(e)) continue;
        seen.add(e);
        battle.addBuff(e, {
          key: P + 'jibian_fushi', duration: Infinity, interval: 1, refresh: 'replace', visible: true,
          onTick: () => {
            if (!e.alive || !e.blockedBy) return;
            const def = Number(e.s && e.s.def), res = Number(e.s && e.s.res);
            if (!(def > 0) && !(res > 0)) return;
            battle.addBuff(e, {
              key: P + 'jibian_fushi:mod', duration: Infinity, refresh: 'replace', visible: false,
              mods: { defFlat: -def * 0.04, resFlat: -res * 0.04 },
            });
          },
        });
      }
    });
  }

  // ---- 1c. 冰霜光环（owner 2026-10-16）: 每 10 秒，你的干员对周围敌人施加寒冷 2s（多次拿按次数缩短间隔）。
  if (has('jibian_shuangguanghuan')) {
    battle.on('battleStart', () => {
      for (const [pid, ids] of picks) {
        const n = ids.get('jibian_shuangguanghuan') ?? 0;
        if (n <= 0) continue;
        const pulse = () => {
          for (const u of playerOps(battle, pid)) {
            if (!u || !u.alive) continue;
            for (const e of battle.foesInRadius(u.x, u.y, 1.5)) battle.applyStatus(e, 'cold', { duration: 2, source: u });
          }
        };
        pulse();
        battle.every(10 / n, pulse);
      }
    }, { priority: 5 });
  }
}

export { chilled, enemyOwner, inBaseRange };
