// Device-only clarity policy. Simulation speed, snapshots and combat results are unaffected.
export const sanitizeModelClarity = value => value === 'sharp' ? 'sharp' : 'auto';
export function modelPixelRatio(deviceRatio, qualityCap = 2, adaptiveScale = 1, clarity = 'auto') {
  const dpr = Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
  return Math.min(dpr, clarity === 'sharp' ? 3 : Math.max(1, qualityCap * adaptiveScale));
}
export function effectiveModelFxTier(tier, clarity, loadLevel) {
  return clarity === 'sharp' && loadLevel >= 1 && tier === 'full' ? 'lite' : tier;
}
// Free every owner's slot and restore its skeleton before destroying the shared textures.
// Rebuilding on a user quality change avoids stale low-resolution caches without destroying owned models.
export function resetModelAtlas(atlas, views, create) {
  for (const view of views) view?._leaveImpostor?.();
  atlas.destroy();
  return create();
}
