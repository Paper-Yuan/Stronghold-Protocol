import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assetCoverage } from '../tools/assets/coverage.mjs';
import { addManifestEntries, presentationUnion, versionAssetData, versionAssetJobs, versionAudioData } from '../tools/assets/versions.mjs';
import { localFxIndexPath } from '../tools/assets/cache.mjs';
import { VERSIONS } from '../shared/versions.js';
import { loadProfile, pinnedShaOf } from '../tools/versions/profiles.mjs';
import { sourceOfProfile } from '../tools/versions/sources.mjs';
import { fxFixture } from './helpers/fxFixtures.js';

const root = path.resolve(import.meta.dirname, '..');
const assets = JSON.parse(readFileSync(path.join(root, 'data/assets.json'), 'utf8'));

/**
 * The Python 3 executable of this machine. The fx tests below drive the extractor's own Python (`tools/local-extract/
 * fx.py`), and the interpreter is `python3` on Linux/macOS but `python` (or `py -3`) on Windows — `spawnSync('python3')`
 * is a plain ENOENT there, and every assertion after it would then pass on a null status.
 * @returns {{cmd: string, pre: string[]} | null}
 */
function python() {
  for (const [cmd, pre] of [['python3', []], ['python', []], ['py', ['-3']]]) {
    // No piped stdio: a sandboxed run refuses to create the pipes (`spawnSync` fails with EPERM), while `ignore` works.
    if (spawnSync(cmd, [...pre, '--version'], { stdio: 'ignore' }).status === 0) return { cmd, pre };
  }
  return null;
}

/**
 * Run a Python script that writes its JSON result to the path in `sys.argv[1]`, and parse that result.
 * The child's stdio is inherited, not piped, for the same reason as in {@link python}: a piped `spawnSync` fails with
 * EPERM under a sandboxed run, and an inherited stderr still shows a crash's traceback. The assertions are unchanged.
 * @param {{cmd: string, pre: string[]}} py
 * @param {string} script Python source writing its result to `sys.argv[1]`
 * @returns {any} the parsed JSON result
 */
function pyJson(py, script) {
  const dir = mkdtempSync(path.join(tmpdir(), 'sp-fx-'));
  const scriptPath = path.join(dir, 'run.py');
  const outPath = path.join(dir, 'out.json');
  writeFileSync(scriptPath, script, 'utf8');
  const r = spawnSync(py.cmd, [...py.pre, '-B', scriptPath, outPath], { stdio: 'inherit' });
  assert.equal(r.status, 0, 'the tools/local-extract/fx.py script failed (its traceback is above)');
  return JSON.parse(readFileSync(outPath, 'utf8'));
}

test('every official version declares comparable pictures, models, clips, icons and scenes without installed art', () => {
  const result = assetCoverage({ root, local: { groups: {} } });
  assert.equal(result.versions.length, VERSIONS.length);
  // 2026-12-06 注册规程第三期下半：盟约四期与 V3_1_1 都参与，但 **V3_1_1 的素材声明还没进 data/assets.json**
  // （旧口径的 data/assets.json 由 tools/fetch-assets 从官方美术索引生成，本机没有 act3 的索引/素材；
  // 上游 v0.4.2 自己提交的 data/assets.json 里已经有这 216 位干员的声明）。
  // 这里按「具名 + 注释」处理（不是 skip）：盟约四期与其它所有版本的缺口必须为空；V3_1_1 的缺口逐条列出，
  // 并且当 act3 的声明补进 data/assets.json 之后（backfill 待 Lead/素材管线定），这条会红，提醒删掉豁免。
  const act3 = 'act3autochess@V3_1_1';
  assert.deepEqual(result.missing.filter((r) => r.version !== act3), [], 'no declared gap outside 规程 V3_1_1');
  const act3Rows = result.missing.filter((r) => r.version === act3);
  assert.ok(act3Rows.length > 0, 'V3_1_1 has no art declaration in data/assets.json yet (backfill pending)');
  assert.ok(act3Rows.every((r) => r.checks && Object.values(r.checks).some((v) => v === 'MISSING')), 'V3_1_1 rows: art not fetched here');
});

test('coverage fails for missing earlier-version pictures, model, skill icon, enemy and strategy art', () => {
  for (const [kind, id, field] of [
    ['chars', 'char_198_blackd', 'avatar'], ['chars', 'char_198_blackd', 'portraitE2'],
    ['chars', 'char_198_blackd', 'spine'], ['skills', 'skchr_blackd_2'],
    ['enemies', 'enemy_1254_lypa'], ['bands', 'band_zumama'],
  ]) {
    const broken = structuredClone(assets);
    if (field) delete broken[kind][id][field];
    else delete broken[kind][id];
    const result = assetCoverage({ root, assets: broken, local: { groups: {} } });
    assert.ok(result.missing.some((r) => r.version === 'act1autochess'), `${kind}.${id}.${field}`);
    assert.equal(result.versions[0].missing, 0, 'the default roster alone would not detect this regression');
  }
});

test('presentation union retains the operators behind reused chess ids and their skills', () => {
  const sets = versionAssetData(root), all = presentationUnion(sets);
  // 281（2026-12-06 注册规程第三期下半后实测）= 原 245 + 规程 V3_1_1 的 36 位干员（图鉴并集按 charId）。
  // 245 的构成见下（保留原注）：229 四官方快照 + 炸惊九个独占 + 默认数据湮灭记录点名的四位 + v79 三位。
  // 复算命令：node -e "import('./tools/assets/versions.mjs').then(m=>console.log(Object.keys(m.presentationUnion(m.versionAssetData('.')).operators).length))"
  assert.equal(Object.keys(all.operators).length, 281);
  // Every chess record contributes its top-level charId — never `backup.charId`, the 补位 prototype (docs/DATA.md).
  for (const id of ['char_219_meteo', 'char_193_frostl', 'char_260_durnar', 'char_002_amiya']) {
    assert.ok(all.operators[id], `${id}: the union takes the chess record's top-level charId`);
  }
  assert.ok(all.operators.char_198_blackd.skills.some((s) => s.skillId === 'skchr_blackd_2'));
  assert.ok(all.enemies.enemy_1254_lypa);
  assert.ok(all.bands.band_zumama);
  // 65（2026-12-06 注册规程后实测）= 原 62 + 规程 V3_1_1 的三个召唤物：
  // token_10073_morphs_ghost（莫菲丝）、token_10018_robrta_mach（罗比菈塔）、token_10037_mitm_trshrb（跃跃）。
  // 原 62 = 60 + 结城理's two Persona summons (token_makoto_orpheus / token_makoto_thanatos, data/backups.json tokens),
  // including the enemy/char-backed summons (enemy_9012_acloon, char_605_cmedic, char_613_acmedc).
  assert.equal(Object.keys(all.tokens).length, 65, 'including enemy/char-backed summons');
  assert.ok(all.tokens.token_makoto_orpheus && all.tokens.token_makoto_thanatos);
});

test('add-only keeps existing nested values, arrays and null while admitting new identities', () => {
  const old = { chars: { old: { avatar: '/old.png', events: ['a'], optional: null } }, audio: { hit: '/hit.mp3' } };
  const next = { chars: { old: { avatar: '/new.png', events: ['b'], optional: 'new' }, added: { avatar: '/added.png' } } };
  assert.deepEqual(addManifestEntries(old, next), { ...old, chars: { ...old.chars, added: next.chars.added } });
  assert.deepEqual(old.chars.old.events, ['a']);
});

test('fx discovery includes each season even when their chess ids collide', (t) => {
  const f = fxFixture(t);
  f.put('data/chess.json', { shared: { charId: 'char_9001_current', skills: [{ skillId: 'sk_current' }] } });
  f.put('data/versions/earlier/chess.json', { shared: { charId: 'char_9002_earlier', skills: [{ skillId: 'sk_earlier' }] } });
  f.put('.cache/gamedata/excel/character_table.json', {
    char_9001_current: { skills: [{ skillId: 'sk_shared[3]' }] },
    char_9002_earlier: { skills: [{ skillId: 'sk_shared[3]', overridePrefabKey: 'skchr_earlier_1' }] },
  });
  const py = python();
  assert.ok(py, 'a Python 3 interpreter is needed to drive tools/local-extract/fx.py');
  const gd = pyJson(py, `import sys, json
sys.path.insert(0, ${JSON.stringify(path.join(root, 'tools/local-extract'))})
import fx
open(sys.argv[1], 'w', encoding='utf-8').write(json.dumps(fx.game_data(${JSON.stringify(f.root)})))
`);
  assert.deepEqual(gd.chars, ['char_9001_current', 'char_9002_earlier']);
  assert.deepEqual(gd.skills.char_9002_earlier, ['sk_earlier']);
  assert.deepEqual(gd.skillOverrides, { char_9002_earlier: { sk_shared: 'skchr_earlier_1' } }, 'official art overrides stay scoped to their operator');
});

test('add-only FX extraction retains shared metadata and old files while crawling only new units', (t) => {
  const f = fxFixture(t);
  const script = `import sys,json,pathlib
from unittest.mock import patch
# This metadata-only fixture must also run on CI without Pillow installed (#881).
sys.modules['PIL'] = None
sys.path.insert(0,${JSON.stringify(path.join(root, 'tools/local-extract'))})
import fx
root=pathlib.Path(${JSON.stringify(f.root)})
out=root/'local'; dest=out/'fx'; dest.mkdir(parents=True)
manifest=root/'local-fx.json'
old={'format':'fx-index','version':fx.INDEX_VERSION,'set':'used',
 'units':{'char_old':{'keep':1}},'projectiles':{'shared':{'keep':2}},
 'skills':{'shared':{'keep':3}},'skins':{'char_old':{'keep':4}},
 'prefabs':{'old':{'file':'prefabs/old.json'}}}
texture={'file':'tex/shared.png','w':2,'h':2}
groups={'fx/tex':{'shared':{'path':'/assets/local/fx/tex/shared.png','kind':'Texture2D','w':2,'h':2}}}
(dest/'index.json').write_text(json.dumps(old))
(dest/'textures.json').write_text(json.dumps({'textures':{'shared':texture}}))
manifest.write_text(json.dumps({'groups':groups}))
(dest/'untouched.bin').write_bytes(b'keep')
def crawl(ab,cabs,ids,*args):
 assert ids==['char_new'],ids
 return ({'char_new':{'added':1}}, {'shared':{'replace':True},'new':{}},
         {'shared':{'replace':True},'new':{}}, {'char_new':{}}, {'old','new'})
def worker(work,*args):
 assert work[4]==['new'],work
 return ({'new':{'file':'prefabs/new.json','refs':['old']}},
         {'shared':{'file':'tex/shared.webp','w':4,'h':4}}, {}, [])
with patch.object(fx,'scan_cabs',return_value={}), \\
 patch.object(fx,'container_index',return_value={'old':'bundle','new':'bundle'}), \\
 patch.object(fx,'client_version',return_value='fixture'), \\
 patch.object(fx,'game_data',return_value={'chars':['char_old','char_new'],'enemies':[],'tokens':[]}), \\
 patch.object(fx,'crawl_units',side_effect=crawl), patch.object(fx,'_export_worker',side_effect=worker):
 fx.export_fx(root,out,{},lambda line:None,selection='used',jobs=1,root=root,fx_manifest=manifest,add_only=True,texture_format='png')
new=json.loads((dest/'index.json').read_text())
for group in ['units','projectiles','skills','skins','prefabs']:
 for key,value in old[group].items(): assert new[group][key]==value,(group,key)
assert 'char_new' in new['units'] and 'new' in new['prefabs']
assert json.loads((dest/'textures.json').read_text())['textures']['shared']==texture
assert json.loads(manifest.read_text())['groups']['fx/tex']==groups['fx/tex']
assert (dest/'untouched.bin').read_bytes()==b'keep'
`;
  const py = python();
  assert.ok(py, 'a Python 3 interpreter is needed to drive tools/local-extract/fx.py');
  const r = spawnSync(py.cmd, [...py.pre, '-B', '-c', script], { stdio: 'inherit' });
  assert.equal(r.status, 0, 'the add-only extraction failed (its traceback is above)');
});
