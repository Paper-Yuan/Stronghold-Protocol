import { resolveSkill, skillRecordOf } from './vfx/skills.js';
import { createSkillAttack } from '../../vfx/createSkillAttack.js';

export const { skillAttackMode } = createSkillAttack({ resolveSkill, skillRecordOf });
