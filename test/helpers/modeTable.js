import { readFileSync } from 'node:fs';
import { decodeTable } from '../../tools/mode-delta.mjs';

export function modeTable(id, name) {
  const read = path => JSON.parse(readFileSync(new URL('../../data/' + path + '.json', import.meta.url), 'utf8'));
  return decodeTable(read(name), read('modes/' + id + '/' + name));
}
