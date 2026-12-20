import { readFileSync } from 'node:fs';

// Nine DUEL equip spell names originated in research 18. Pin the canonical
// source ids instead of reading another installed mode's tables.
const sourceIds = [
  'chess_item_jibian_banteng', 'chess_item_jibian_chaodabei', 'chess_item_jibian_gaoluzhipiao',
  'chess_item_jibian_jisusongda_epic', 'chess_item_jibian_trophy', 'chess_item_mujica_mask_a',
  'chess_item_sees_armband_a', 'chess_item_sees_evoker_a', 'chess_item_sees_uniform_a',
];

export function duelPeriodItems(items) {
  const source = new URL('../docs/research/18-zhaijing-content.json', import.meta.url);
  const research = JSON.parse(readFileSync(source, 'utf8'));
  const out = { ...items };
  for (const id of sourceIds) {
    if (!research.items[id] || out[id]) throw new Error('Missing or duplicate DUEL equipment source: ' + id);
    out[id] = research.items[id];
  }
  // DUEL also uses the four equipment names from research 20. Keep both
  // source forms so its normal/elite selection is unchanged.
  const ann = new URL('../docs/research/20-annihilation-mods.json', import.meta.url);
  const { records } = JSON.parse(readFileSync(ann, 'utf8')).items;
  for (const number of ['01', '02', '03', '04']) {
    for (const form of ['a', 'b']) {
      const id = 'chess_item_c_' + number + '_e_' + form;
      if (!records[id] || out[id]) throw new Error('Missing or duplicate DUEL equipment source: ' + id);
      out[id] = records[id];
    }
  }
  return out;
}
