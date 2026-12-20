import { fxForm } from '/client-shared/protocol.js';
import { ANIM, UF } from '/client-shared/constants.js';
import { createInterpolation } from '../../createInterpolation.js';

export const { TUPLE, COSMETIC_EVENTS, isCosmeticEvent, frameTime, normalizeSnapshot, SnapshotBuffer } = createInterpolation({ fxForm, ANIM, UF });
