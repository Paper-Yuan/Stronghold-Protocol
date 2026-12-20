// 湮灭专属棋子中没有同角色通用实现的两名。数值取对应普通 / 金色棋记录。
import { num, statBuff, talentBb } from './shared/tier1.js';

export const ANN_KITS = {
  char_260_durnar(bb, chess) {
    const t = talentBb(chess, 0);
    return {
      skill: {
        kind: 'duration', mods: { atkPct: num(bb.atk) },
        attack: { dmgType: 'arts', hitAllBlocked: true },
      },
      install(battle, unit) {
        statBuff(battle, unit, 'durnar:guard', { atkPct: num(t.atk), defPct: num(t.def) });
      },
    };
  },
  char_002_amiya(bb, chess, def) {
    const t = talentBb(chess, 0);
    return {
      skill: {
        kind: 'duration', mods: { atkPct: num(bb.atk), hpPct: num(bb.max_hp) },
        targeting: { rangeGrid: def.skill.rangeGrid },
        attack: { dmgType: 'true' },
        onEnd({ battle, unit, reason }) {
          if (reason === 'duration' && unit.alive) battle.retreat(unit, { reason: 'retreat' });
        },
      },
      install(battle, unit) {
        battle.on('attack', ({ attacker }) => {
          if (attacker === unit) unit.skill?.gainSp(num(t['amiya_t_1[atk].sp']), 'talent');
        }, { owner: unit });
        battle.on('kill', ({ killer, victim }) => {
          if (killer === unit && victim.side === 'enemy') unit.skill?.gainSp(num(t['amiya_t_1[kill].sp']), 'talent');
        }, { owner: unit });
      },
    };
  },
};
