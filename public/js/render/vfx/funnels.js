import { mountPointType } from './skills.js';
import { castPhase } from './skillfx.js';
import { createFunnels } from './createFunnels.js';

export const { FUNNEL_CLASS, projectileHits, funnelPlan, planKeys, initialCount } = createFunnels({ mountPointType, castPhase });
