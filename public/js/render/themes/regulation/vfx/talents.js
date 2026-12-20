import { planUses, emptyPlan, planKeys, resolveSkill } from './skills.js';
import { createTalents } from '../../../vfx/createTalents.js';

export const { nodeUses, activeTalentKeys, talentBindings, triggerKinds, formModes, toggleOn, bindingKeys, bindable, _lc } = createTalents({ planUses, emptyPlan, planKeys, resolveSkill });
