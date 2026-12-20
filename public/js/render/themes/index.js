import { versionById } from '../../../../shared/versions.js';
import { covenant } from './covenant.js';
import { regulation } from './regulation.js';

/** @typedef {typeof covenant | typeof regulation} RenderTheme */

/** Resolve once per mount. A pending import can never switch another view's theme.
 * @returns {RenderTheme}
 */
export function resolveRenderTheme(versionId) {
  return versionById(versionId)?.family === 'regulation' ? regulation : covenant;
}
