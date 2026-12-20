// Only use the owner's current private view. Attached items have no kind in pieceView.
export function paymentChoices(ef, priv, items) {
  return ef.costOptions.map((cost) => {
    const gear = cost.sendEquip;
    const candidates = [];
    if (gear) {
      const add = (item, host, slot) => {
        const rec = items?.[item?.id];
        if (rec?.itemType === 'EQUIP' && Number.isInteger(item.uid)) {
          candidates.push({ uid: item.uid, name: rec.name, host, slot: slot + 1 });
        }
      };
      if (gear.from === 'hand') {
        priv.hand.forEach((item, i) => {
          if (item?.kind === 'item') add(item, null, i);
        });
      } else {
        for (const host of priv.board) {
          if (host.kind === 'chess') host.items?.forEach((item, i) => add(item, host, i));
        }
      }
    }
    const available = gear ? candidates.length : (priv.duel.counters?.[cost.counter.key] ?? 0);
    const required = (gear || cost.counter).n;
    return { cost, candidates, available, required, enabled: available >= required && priv.funds >= (ef.cost?.funds ?? 0) };
  });
}

// Never omit the choice or ask the server to pick arbitrary equipment.
export function paymentArgs(choices, branchIndex, selected) {
  const choice = choices[branchIndex];
  if (!Number.isInteger(branchIndex) || !choice?.enabled) return null;
  if (!choice.cost.sendEquip) return selected.length ? null : { branchIndex };
  if (selected.length !== choice.required || new Set(selected).size !== selected.length
    || !selected.every((uid) => choice.candidates.some((item) => item.uid === uid))) return null;
  return { branchIndex, discardUids: [...selected] };
}
