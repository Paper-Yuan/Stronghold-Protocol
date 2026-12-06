// Public teammate information only: no extra requests or private board inspection.
export function teamBuildSummary(player, getBond, getBand) {
  const bonds = (Array.isArray(player?.bonds) ? player.bonds : []).flatMap(state => {
    if (!state || state.off) return [];
    const record = getBond(state.bondId);
    if (!record || typeof record.isCore !== 'boolean') return [];
    const number = Number(state.layers);
    return [{
      id:state.bondId, name:record.name || state.bondId, core:record.isCore,
      layers:Number.isFinite(number) ? Math.max(0, Math.trunc(number)) : 0,
      active:!!state.active, count:Number(state.count) || 0,
      order:Number(record.identifier) || 0,
    }];
  });
  const highest = core => bonds.filter(bond => bond.core === core).sort((a, b) =>
    b.layers - a.layers || Number(b.active) - Number(a.active) || b.count - a.count ||
    a.order - b.order || String(a.id).localeCompare(String(b.id))
  )[0] || null;
  const ids = Array.isArray(player?.bandIds) && player.bandIds.length ? player.bandIds : player?.bandId ? [player.bandId] : [];
  const strategies = ids.filter(id => typeof id === 'string' && id).map(id => {
    const record = getBand(id);
    return {id, name:record?.name || id, effect:record?.effectName || ''};
  });
  return {main:highest(true), secondary:highest(false), strategies};
}
