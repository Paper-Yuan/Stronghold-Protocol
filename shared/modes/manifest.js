import { N_ } from '../i18n.js';
import { ANNIHILATION_DIFFICULTY } from '../annihilation-constants.js';
import { ZHAJING_DIFFICULTY } from '../zhajing-constants.js';
import { DUEL_DIFFICULTY } from '../duel-constants.js';

export { ANNIHILATION_DIFFICULTY, ZHAJING_DIFFICULTY, DUEL_DIFFICULTY };

// Keep this dependency leaf independent of versions.js (which consumes constants.js).
const pinned = Object.freeze({ allowInfinite: false, lockVersion: true, pinVersion: 'act2autochess' });
const fixedPool = Object.freeze({ ...pinned, lockDifficulty: true });

/** @typedef {{ id: string, difficulty?: string, name?: string, color?: string, code?: string,
 *   locks: { allowInfinite: boolean, lockVersion: boolean, lockDifficulty?: boolean, pinVersion?: string } }} ModeManifest */

/** @type {readonly Readonly<ModeManifest>[]} */
export const MODE_MANIFESTS = Object.freeze([
  Object.freeze({ id: 'overlimit', locks: Object.freeze({ allowInfinite: true, lockVersion: false }) }),
  Object.freeze({ id: 'zhajing', difficulty: ZHAJING_DIFFICULTY, locks: fixedPool,
    name: N_('炸惊模拟'), color: '#17d9a0', code: 'AC-8' }),
  Object.freeze({ id: 'annihilation', difficulty: ANNIHILATION_DIFFICULTY, locks: pinned,
    name: N_('湮灭模拟'), color: '#5b0a14', code: 'AC-5' }),
  Object.freeze({ id: 'duelx', difficulty: DUEL_DIFFICULTY, locks: fixedPool,
    name: N_('决斗模拟'), color: '#7a5cff', code: 'AC-10' }),
]);

const themed = MODE_MANIFESTS.filter((m) => m.difficulty);
export const MODE_NAMES = Object.fromEntries(themed.map((m) => [m.difficulty, m.name]));
export const MODE_COLORS = Object.fromEntries(themed.map((m) => [m.difficulty, m.color]));
