// The full Zhajing build is checked by validateAll and attachPotential before
// splitting. Keep its original insertion order and every per-rank variant.
export const ZHAJING_TABLES = Object.freeze([
  'config', 'chess', 'items', 'bands', 'bonds', 'garrisons', 'backups', 'jibianBonds', 'zjDefaultLoadout',
]);

// Inverse of applyZhajingContent. Use research ids, not just visible flags:
// several imported copies have zhajing:false and share official character ids.
export function removeZhajing(files, content) {
  for (const table of ['chess', 'items', 'bands', 'bonds', 'garrisons']) {
    for (const id of Object.keys(content[table])) delete files[table][id];
  }
  for (const id of Object.keys(content.bondZjOverrides)) delete files.bonds[id]?.zj;
  for (const [id, token] of Object.entries(content.backupTokens)) {
    const variants = files.backups.tokens[id].variants;
    for (const owner of Object.keys(token.variants || {})) delete variants[owner];
    if (!Object.keys(variants).length) delete files.backups.tokens[id];
  }
  const { config } = files;
  delete config.modes.mode_single_zhajing;
  delete config.modes.mode_multi_zhajing;
  config.hiddenCore.difficulties = config.hiddenCore.difficulties.filter((d) => d !== 'ZHAJING');
  delete config.bans.ZHAJING;
  delete config.rewards.difficultyFactor.ZHAJING;
  for (const row of config.trophies.byRoundsPassed) delete row.ZHAJING;
  delete config.trophies.hiddenCore.ZHAJING;
  delete files.jibianBonds;
  delete files.zjDefaultLoadout;
}
