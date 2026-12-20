import { FX_KINDS } from './kinds.js';
import { UF } from '/client-shared/constants.js';
import { createLocks } from '../../../fx/createLocks.js';

export const { FxLocks } = createLocks({ FX_KINDS, UF });
