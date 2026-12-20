/** Keep the regulation scene, its client-shared tables and equipment art lazy. */
export const regulation = Object.freeze({
  id: 'regulation',
  loadScene: () => import('./regulation/app.js'),
  showBars: (info, treasureArt) => info.defId !== 'enemy_9038_achest' && info.spine !== treasureArt,
  previewImmediately: true,
  limitCrowds: false,
});
