import { FX_KINDS } from './kinds.js';
import { UF } from '../../../../shared/constants.js';
import { createLocks } from './createLocks.js';

export const { FxLocks } = createLocks({ FX_KINDS, UF });
