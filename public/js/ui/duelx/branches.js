// The server exposes aggregate usability. Never infer a negative from a partial
// trigger log or the five-card preview of a hidden deck.
import { t } from '../../../shared/i18n.js';

export function branchesOf(ef) {
  return ef?.op?.kind === 'choose' ? ef.op.branches : ef?.branches;
}

export function matchesLock(card, lock) {
  return (lock.minTier != null && card.tier < lock.minTier)
    || (lock.source && card.source !== lock.source)
    || !lock.fields?.length || lock.fields.some((f) => card.bonds.includes(f));
}

export function branchChoices(ef, priv, pool, tiles) {
  const duel = priv.duel;
  const hand = priv.hand.filter((p) => p && p.uid !== ef.uid && !p.duelFrozen);
  const board = priv.board.filter((p) => p.kind === 'chess' && p.uid !== ef.uid);
  const grave = (duel.grave?.entries || []).map((p, idx) => ({ ...p, idx })).filter((p) => !p.revived);
  const record = (p) => p.kind === 'chess' ? pool?.chess?.[p.id] : pool?.items?.[p.id];
  const match = (p, filter) => {
    const rec = record(p);
    const type = p.kind === 'chess' ? 'chess' : rec?.itemType;
    return (!filter.field || rec?.bonds?.includes(filter.field))
      && (!filter.cardType || type === filter.cardType)
      && (!filter.maxTier || (rec?.tier ?? p.tier) <= filter.maxTier)
      && (!filter.nativeAlchemist || ['char_4232_hbound', 'char_1039_thorn2'].includes(rec?.charId));
  };
  return (branchesOf(ef) || []).map((branch, index) => {
    // Mirror _duelCheck: branch keys override the corresponding parent keys.
    const selected = { ...ef, ...branch };
    const { op, lock = op.lock } = selected;
    const cost = selected.cost || {};
    const conditions = [ef.condition, branch.condition].filter(Boolean);
    const summon = op.kind === 'summonHand';
    const recover = op.kind === 'recover' || op.kind === 'revive';
    const locks = [...(duel.duelLocks || [])];
    if (lock?.scope === 'fullRound') locks.push(lock);
    const allowed = (p, source) => locks.every((l) => matchesLock({
      bonds: record(p)?.bonds || [], tier: record(p)?.tier ?? p.tier, source,
    }, l));
    const sources = summon ? hand.filter((p) => p.kind === 'chess' && match(p, op)
      && allowed(p, 'hand') && (!tiles || tiles(p, cost).length)) : [];
    const rows = recover ? grave.filter((p) => match(p, op)
      && (op.kind !== 'revive' || (p.kind === 'chess' && allowed(p, 'grave')))) : [];
    function refusal() {
      if (!ef.usable || branch.usable === false) return branch.why || ef.why || t('当前无法发动');
      if (priv.funds < cost.funds) return t('资金不足');
      if (cost.counter && (duel.counters?.[cost.counter.key] ?? 0) < cost.counter.n) return t('指示物不足');
      if (hand.length < cost.discard || board.length < cost.sacrifice) return t('没有足够的支付对象');
      if (lock?.scope === 'fullRound' && duel.duelSpecialSummons?.some((s) => !matchesLock(s, lock))) {
        return t('本回合的特殊召唤不符合限制');
      }
      for (const condition of conditions) {
        const d = condition.distinct;
        if (d && new Set(grave.filter((p) => match(p, { field: d.field, cardType: d.kind === 'operator' ? 'chess' : d.kind }))
          .map((p) => p.id)).size < d.n) return t('墓地不同名卡数量不足');
        const counter = condition.counterAtLeast;
        if (counter && (duel.counters?.[counter.key] ?? 0) < counter.n) return t('指示物不足');
      }
      if (summon && !sources.length) return t('没有可特召的手牌或合法落点');
      if (recover && !rows.length) return t('墓地没有合法目标');
      if (op.kind === 'search' && (priv.shop?.rewardOffer || duel.size === 0)) return t('当前无法检索');
      if (op.kind === 'bounceHand' && !priv.board.some((p) => p.kind === 'chess' && match(p, op))) return t('没有合法的场上目标');
      return null;
    }
    const why = refusal();
    const pending = conditions.some((c) => c.distinctActivated) || op.kind === 'search';
    return { index, selected, why, pending, sources, rows };
  });
}
