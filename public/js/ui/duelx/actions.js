// DUEL commands are card-specific. Changing zones always requires a game rule or an effect.
import { t } from '../../../shared/i18n.js';
import { PHASE } from '../../../shared/constants.js';
import { matchesLock } from './branches.js';

export function canDuelSummon(piece, record, duel) {
  if (piece?.kind !== 'chess') return false;
  if (piece.duelFreeDeploy) {
    const card = { source: 'hand', tier: piece.tier ?? record?.tier, bonds: record?.bonds || [] };
    return (duel?.duelLocks || []).every((lock) => matchesLock(card, lock));
  }
  const quota = duel?.summon;
  if (!quota || quota.used >= quota.limit) return false;
  const permit = duel.extraNormalPermit;
  if (!permit || quota.used < quota.limit - 1) return true;
  return !!permit.remaining && (permit.maxTier == null || (piece.tier ?? record?.tier) <= permit.maxTier)
    && (!permit.allowedFields || permit.allowedFields.some((field) => record?.bonds?.includes(field)));
}

export function dockActions(sel, ctx = {}) {
  if (ctx.picking || !ctx.editable || ctx.phase !== PHASE.PREP || !sel || sel.token || !['hand', 'board', 'zone'].includes(sel.kind)) return [];
  const actions = [];
  const add = (id, label) => actions.push({ id, label, enabled: true });
  // MDPro3 式指令菜单：先给这张卡自己的主命令，再给效果。手牌干员＝打出（本模式规则里就是通常召唤），
  // 装备魔法＝装备，魔陷＝发动 / 盖放；场上干员可使用每回合一次的退场指令。
  if (sel.kind === 'hand' && !sel.spell) {
    if (sel.item) {
      if (ctx.equipTargets > 0) add('equip', t('装备'));
    } else if (ctx.canSummon && (sel.cost ?? 0) <= ctx.funds) {
      add('deploy', sel.free ? t('特殊召唤') : t('打出'));
    }
  }
  // 陷阱是盖放（整备期设置、战斗中触发），魔法是发动；干员自己的整卡效果仍叫「发动效果」。
  const effectLabel = sel.kind === 'hand' && sel.trap ? t('盖放')
    : sel.kind === 'hand' && sel.spell ? t('发动')
      : t('发动效果');
  if (ctx.effectUsable) add('effect', effectLabel);
  if (ctx.canRetire && sel.kind === 'board' && !sel.item && !sel.spell) add('retire', t('主动退场'));
  return actions;
}
