import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';

// A27 covers untracked files and works in a source archive or a dirty checkout.
export function nonDuelData(root) {
  const dir = join(root, 'data');
  const hashes = {};
  for (const file of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const path = join(file.parentPath, file.name);
    if (!path.startsWith(join(dir, 'duelx') + sep)) {
      hashes[path] = createHash('sha256').update(readFileSync(path)).digest('hex');
    }
  }
  return hashes;
}
