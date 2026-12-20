import { talentBindings, toggleOn, triggerKinds, bindable, bindingKeys } from './talents.js';
import { slotKey, lifeOf } from './skills.js';
import { UF } from '/client-shared/constants.js';
import { createTalentFx } from '../../../vfx/createTalentFx.js';

export const { TALENT_CAST_S, TRIGGER_HOLD_S, TalentFx } = createTalentFx({ talentBindings, toggleOn, triggerKinds, bindable, bindingKeys, slotKey, lifeOf, UF });

export { nodeUses } from './talents.js';
