// Inverse of the additions from research 15, 16 and 20. Never mutate the
// canonical room snapshot when projecting the official and Zhajing views.
export function removeAnnihilation(files, mods) {
  for (const table of ['chess', 'bonds', 'garrisons']) {
    for (const id of Object.keys(mods[table])) delete files[table][id];
  }
  for (const id of Object.keys(mods.items.records)) delete files.items[id];
  for (const record of Object.values(files.chess)) delete record.annBonds;
  for (const bond of Object.values(files.bonds)) delete bond.ann;
  for (const [id, effect] of Object.entries(files.effects)) if (effect.annOnly) delete files.effects[id];
  for (const boss of Object.values(files.bosses)) delete boss.bloodPoint?.ANNIHILATION;
  const { config, choices } = files;
  for (const id of ['mode_single_annihilation', 'mode_multi_annihilation']) {
    delete config.modes[id];
    delete choices.schedule[id];
  }
  choices.cards.tactic = choices.cards.tactic.filter(card => !card.annOnly);
  config.hiddenCore.difficulties = config.hiddenCore.difficulties.filter(d => d !== 'ANNIHILATION');
  delete config.bans.ANNIHILATION;
  delete config.rewards.difficultyFactor.ANNIHILATION;
  delete files.relics;
}
