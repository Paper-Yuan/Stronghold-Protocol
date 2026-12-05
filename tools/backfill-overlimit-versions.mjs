// tools/backfill-overlimit-versions.mjs — 把超限模拟的数据补进三个官方赛季版本（业主 2026-11-02）。
//
// 为什么需要单独的补齐步骤：`tools/build-data.mjs` 从官方 gamedata 快照重建整个版本目录，而三个版本各自钉在
// 不同的 Kengxxiao/ArknightsGameData commit 上；没有那几份 `.cache/gamedata@<sha>/` 的机器（干净 checkout、CI、
// 离线工作站）跑不了 `npm run build-data -- --version …`。但超限这部分数据**完全不依赖官方表**：它是
// docs/research/22–25 的超限 research + 本仓的生成规则，与版本无关。所以本脚本：
//   · 读 research 22 / 23 / 24 / 25（唯一源头，绝不手改 data/**）；
//   · 对 `data/versions/<slug>/` 的三份数据做纯追加：
//       bonds.json                每条盟约加 `inf` 覆盖块（版本正文 + 追加的「【超限模拟】…」行）
//       effects.json + items.json FGO-SP 发放的「万色悠滞之核」
//       relicsOverlimit.json / relicsOverlimitNegative.json  两张词条表（与默认版本同源）
//   · 幂等：已补齐的版本原样跳过；第二次运行写出的字节与第一次相同。
// `build-data.mjs` 本身已对**所有**官方版本生成这套数据（见其中的 overlimit 段），所以联网 / 有缓存时直接
// `node tools/build-data.mjs --version <id>` 也会得到同样的结果；本脚本只是没有官方快照时的等价补齐路径。
//
// 用法：
//   node tools/backfill-overlimit-versions.mjs            # 补齐并写盘
//   node tools/backfill-overlimit-versions.mjs --check    # 只检查，不写（CI 的只读校验）
//   node tools/backfill-overlimit-versions.mjs --version act1autochess   # 只处理一个版本（可重复）

import { readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_VERSION, VERSIONS } from '../shared/versions.js';
import { richTextPlain } from '../public/js/ui/richText.js';
import {
  applyOverlimitBonds, applyOverlimitItems, buildOverlimitNegativeRelics, buildOverlimitRelics,
} from './overlimit-data.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RESEARCH = join(ROOT, 'docs', 'research');
const CHECK = process.argv.includes('--check');

/** Read one research JSON. */
const research = async (name) => JSON.parse(await readFile(join(RESEARCH, name), 'utf8'));
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));

/**
 * Write minified JSON exactly as tools/build-data.mjs does (JSON.stringify, no trailing newline), atomically.
 * @param {string} path @param {any} value
 */
async function writeJson(path, value) {
  const tmp = `${path}.tmp-${process.pid}`;
  await writeFile(tmp, JSON.stringify(value));
  await rename(tmp, path);
}

/** `desc = richTextPlain(descRaw)` for every record that carries a raw text (the repo's text rule). */
function checkTextPairs(file, label, errors) {
  for (const [id, rec] of Object.entries(file)) {
    if (!rec || typeof rec !== 'object') continue;
    if (typeof rec.descRaw === 'string' && richTextPlain(rec.descRaw) !== rec.desc) errors.push(`${label} ${id}: desc ≠ richTextPlain(descRaw)`);
    if (typeof rec.effectDescRaw === 'string' && rec.effectDesc != null && richTextPlain(rec.effectDescRaw) !== rec.effectDesc) errors.push(`${label} ${id}: effectDesc ≠ richTextPlain(effectDescRaw)`);
  }
}

/** The versions named by `--version`, defaulting to every non-default registry id. */
function targets() {
  const wanted = [];
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) if (argv[i] === '--version' && argv[i + 1]) wanted.push(argv[++i]);
  const ids = wanted.length ? wanted : VERSIONS.map((v) => v.id).filter((id) => id !== DEFAULT_VERSION);
  for (const id of ids) {
    if (id === DEFAULT_VERSION) throw new Error(`${id} is the default version: its data already carries 超限 (build-data)`);
    if (!VERSIONS.some((v) => v.id === id)) throw new Error(`unknown version ${JSON.stringify(id)}`);
  }
  return [...new Set(ids)];
}

async function main() {
  const sr = {
    bonds: await research('22-overlimit-bonds.json'),
    relics: await research('23-overlimit-relics.json'),
    negative: await research('24-overlimit-negative-relics.json'),
    items: await research('25-overlimit-items.json'),
  };
  // the tables are version-independent: build once and require them to match the default build's committed files
  const relics = buildOverlimitRelics(sr.relics, { warn: (m) => console.warn(`[backfill] ${m}`) });
  const negative = buildOverlimitNegativeRelics(sr.negative, { warn: (m) => console.warn(`[backfill] ${m}`) });
  const errors = [...relics.errors, ...negative.errors];
  for (const [name, built] of [['relicsOverlimit', relics.file], ['relicsOverlimitNegative', negative.file]]) {
    const def = await readJson(join(ROOT, 'data', `${name}.json`));
    if (JSON.stringify(def) !== JSON.stringify(built)) errors.push(`${name}: the research build does not match data/${name}.json (rebuild the default data first)`);
  }
  if (errors.length) throw new Error(`[backfill] the research tables are invalid:\n  ${errors.join('\n  ')}`);

  let wrote = 0;
  for (const id of targets()) {
    const entry = VERSIONS.find((v) => v.id === id);
    const dir = join(ROOT, 'data', entry.dir);
    const bonds = await readJson(join(dir, 'bonds.json'));
    const effects = await readJson(join(dir, 'effects.json'));
    const items = await readJson(join(dir, 'items.json'));
    const before = { bonds: JSON.stringify(bonds), effects: JSON.stringify(effects), items: JSON.stringify(items) };

    const errs = [];
    // bonds: append the 超限 lines to this version's own text (idempotent: an already-overlaid record is checked, not re-appended).
    // A version need not have every overlaid bond (第一期 lacks 【卡西米尔】/【叙拉古】): only the ones it has are expected.
    const overlayIds = Object.keys(sr.bonds.bondInfOverrides || {});
    const expected = overlayIds.filter((bondId) => bonds[bondId]);
    const doneBonds = expected.filter((bondId) => bonds[bondId]?.inf).length;
    if (doneBonds === 0) applyOverlimitBonds({ bonds }, sr.bonds, { versionData: true });
    else if (doneBonds !== expected.length) errs.push(`${id}: bonds are half-overlaid (${doneBonds} of ${expected.length}); rerun build-data for this version`);
    // items: add the FGO-SP equipment (idempotent by id)
    const itemIds = Object.keys(sr.items.items?.records || {});
    if (itemIds.every((itemId) => !items[itemId])) applyOverlimitItems({ effects, items }, sr.items);
    else if (!itemIds.every((itemId) => items[itemId] && effects[items[itemId].effectId])) errs.push(`${id}: the 超限 item is half-present; rerun build-data for this version`);
    checkTextPairs(bonds, `${id} bonds`, errs);
    if (errs.length) throw new Error(`[backfill] ${id}:\n  ${errs.join('\n  ')}`);

    const changed = before.bonds !== JSON.stringify(bonds) || before.effects !== JSON.stringify(effects) || before.items !== JSON.stringify(items);
    // the two relic tables are generated from version-independent research: each version must carry exactly the default's
    let tablesOk = true;
    for (const [name, built] of [['relicsOverlimit', relics.file], ['relicsOverlimitNegative', negative.file]]) {
      try {
        if (JSON.stringify(await readJson(join(dir, `${name}.json`))) !== JSON.stringify(built)) tablesOk = false;
      } catch { tablesOk = false; }
    }
    if (CHECK) {
      console.log(`[backfill] ${id}: ${changed ? 'would update bonds/effects/items' : 'bonds/effects/items up to date'}; relic tables ${tablesOk ? 'match' : 'MISSING/STALE'}`);
      continue;
    }
    let touched = false;
    if (changed) {
      await writeJson(join(dir, 'bonds.json'), bonds);
      await writeJson(join(dir, 'effects.json'), effects);
      await writeJson(join(dir, 'items.json'), items);
      touched = true;
    }
    if (!tablesOk) {
      await writeJson(join(dir, 'relicsOverlimit.json'), relics.file);
      await writeJson(join(dir, 'relicsOverlimitNegative.json'), negative.file);
      touched = true;
    }
    if (touched) wrote++;
    console.log(`[backfill] ${id}: ${changed ? 'bonds/effects/items updated' : 'bonds/effects/items unchanged'}, relic tables ${tablesOk ? 'unchanged' : 'written'}`);
  }
  if (!CHECK) console.log(`[backfill] ${wrote} version(s) written`);
}

await main();
