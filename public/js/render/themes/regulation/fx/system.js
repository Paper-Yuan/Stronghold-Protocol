import { fxAtlas } from '../textures.js';
import { ensureDamageFonts } from './fonts.js';
import { MAX_PARTICLES } from './limits.js';
import { FxLocks } from './locks.js';
import { FxArrivals } from './arrivals.js';
import { FxSim } from './simfx.js';
import { projSpeed } from './speeds.js';
import { createFxSystem } from '../../../fx/createSystem.js';

export const FxSystem = createFxSystem({ fxAtlas, ensureDamageFonts, MAX_PARTICLES, projSpeed, FxLocks, FxArrivals, FxSim });
