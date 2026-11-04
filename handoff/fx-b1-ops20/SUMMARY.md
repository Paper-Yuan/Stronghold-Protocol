# B1 — 20 名干员官方战斗特效接入（默认 unit，2026-11-01）

客户端 `E:\Hypergryph Launcher\games\Arknights`（`Arknights_Data\StreamingAssets\AB\Windows`，
`26-10-20-11-10-38-04170990`，与 B0 同一版本）。缺口来源 `E:\Workbox\_unpack\fx-gap\gap.json`：
`batches.operators[0]`（按 charId 字母序前 20 名，已跳过 B0 做完的 `char_4217_makoto` / `char_4182_oblvns`），
共 20 个 effect bundle、**277 个 key**（`scan-effects.tsv` 里以这 20 个 bundle 为来源的 `effect` 行去重后 277，与
batch 的 277 一致；每名干员一个独立 bundle，故 20 名之和 = 并集 = 277）。

**成法完全照 B0**：`extract.py --only fx --fx-keys …`（只增）→ `fetch-assets --offline --add-only` →
`inject-skins-assets` → `inject-skin-voices` → `sync-static-web`；`units` 用客户端实读（`charpack/<charId>.ab`
的 modes/skills/talents/abilities + `chararts/<charId>.ab defaultskin` 的挂点），逐 key 只增不删、同 key 不同内容
直接拒写。本批**只做干员默认 unit**，`@skin` 皮肤 unit 留给后续批次。

## ① 20 名干员与各自键数

| # | charId | 名字 | effect bundle | 键 | modes | skills（客户端 prefab） | 挂点 | 本 unit 引用键 |
|---|---|---|---|---|---|---|---|---|
| 1 | `char_002_amiya` | 阿米娅 | `amiya.ab` | 28 | Default/S2/S3 | skchr_amiya_2, skchr_amiya_3, skcom_attack_speed_up | 5 | 16 |
| 2 | `char_109_fmout` | 远山 | `fmout.ab` | 6 | Default/S2 | skchr_fmout_2, skcom_attack_speed_up | 4 | 8 |
| 3 | `char_133_mm` | 梅 | `mm.ab` | 9 | Default/S2 | skchr_mm_1, skchr_mm_2 | 3 | 5 |
| 4 | `char_135_halo` | 星源 | `halo.ab` | 29 | Default/S2 | skchr_halo_1, skchr_halo_2 | 4 | 12 |
| 5 | `char_193_frostl` | 霜叶 | `frostl.ab` | 8 | Default/S2 | skchr_frostl_1, skchr_frostl_2 | 3 | 10 |
| 6 | `char_198_blackd` | 讯使 | `blackd.ab` | 2 | Default | skchr_blackd_2, skcom_charge_cost | 2 | 4 |
| 7 | `char_215_mantic` | 狮蝎 | `mantic.ab` | 20 | Default/S1/S2 | skchr_mantic_1, skchr_mantic_2 | 2 | 12 |
| 8 | `char_218_cuttle` | 安哲拉 | `cuttle.ab` | 11 | Default/S2 | skchr_cuttle_2, skcom_atk_up | 3 | 12 |
| 9 | `char_219_meteo` | 陨星 | `meteo.ab` | 24 | Default | skchr_meteo_1, skchr_meteo_2 | 4 | 9 |
| 10 | `char_230_savage` | 暴行 | `savage.ab` | 5 | Default | skchr_savage_1, skchr_savage_2 | 3 | 5 |
| 11 | `char_243_waaifu` | 槐琥 | `waaifu.ab` | 12 | Default/S1/S2 | skchr_waaifu_1, skchr_waaifu_2 | 2 | 8 |
| 12 | `char_260_durnar` | 坚雷 | `durnar.ab` | 17 | Default/S1/S2 | skchr_durnar_1, skchr_durnar_2, skcom_atk_up* | 4 | 9 |
| 13 | `char_271_spikes` | 芳汀 | `spikes.ab` | 28 | Default/S1/S2 | skchr_spikes_1, skchr_spikes_2 | 4 | 10 |
| 14 | `char_304_zebra` | 暴雨 | `zebra.ab` | 16 | Default/S2 | skchr_zebra_1, skchr_zebra_2 | 3 | 8 |
| 15 | `char_345_folnic` | 亚叶 | `folnic.ab` | 8 | Default/S2 | skchr_folnic_1, skchr_folnic_2 | 3 | 8 |
| 16 | `char_348_ceylon` | 锡兰 | `ceylon.ab` | 4 | Default/S2 | skchr_ceylon_1, skchr_ceylon_2 | 3 | 5 |
| 17 | `char_355_ethan` | 伊桑 | `ethan.ab` | 6 | Default/S1/S2 | skchr_ethan_1, skchr_ethan_2 | 3 | 6 |
| 18 | `char_4004_pudd` | 布丁 | `pudd.ab` | 8 | Default/S2 | skchr_pudd_2, skcom_attack_speed_up | 4 | 9 |
| 19 | `char_4045_heidi` | 海蒂 | `heidi.ab` | 20 | Default/S1/S2 | skchr_heidi_1, skchr_heidi_2 | 3 | 9 |
| 20 | `char_4119_wanqin` | 万顷 | `wanqin.ab` | 16 | Default/S1/S2 | skchr_wanqin_1, skchr_wanqin_2, skcom_assist_cost* | 2 | 8 |
| | **合计** | | **20 bundle** | **277** | | **39 skill 条目（36 新）** | | **173（161 个不同键）** |

`*` 两处是**干员本地 skill 别名**（`unit.skillAliases`，来自 `character_table.skills[].overridePrefabKey`，与
`fx.py` 既有语义一致；只有这 2 名有）：`char_260_durnar` 的 `skcom_atk_up → skchr_durnar_1`、
`char_4119_wanqin` 的 `skcom_assist_cost → skchr_wanqin_1`。渲染层 `skills.js resolveSkill` 先查
`unit.skills[<id>]`，别名命中，故不是悬空（见 §③）。

**skills 映射以客户端 prefab 为准**（`logs/skillmap.txt`）：20 名干员在 `data/chess.json` + `data/backups.json`
里的每个 `prefabId`（含 `[3]` 这类 rank 后缀，`skills.js skillIdsOf` 会去后缀）都能在 `unit.skills` 找到，
**0 未映射、0 悬空**；共享技能（`skcom_attack_speed_up` / `skcom_charge_cost` / `skcom_atk_up` /
`skcom_assist_cost`）一律落成客户端真实存在的 `[uc]skills.ab` prefab 键，不做命名猜测。

爬取方式：直接用仓库既有 `tools/local-extract/fx.py` 的 `crawl_units()`（一次只爬这 20 个 charId），
`units/skins/projectiles/skills` 由它按客户端实读产出，日志 `logs/crawl.log`：

```
fx: 39 skills: 36 with effect roles, 2 drawn by the mode they switch to only, 1 without effects; 0 name keys no role places; 3 modes found by name (1884 buff templates with effects)
fx: char: talents of 6 units (6 keys, 8 nodes), abilities of 2 units (common 0, general 2, trait 0); when: passive 9, toggle 1; 0 with template triggers
wrote crawl.json: 20 units, 20 skins, 21 projectiles, 39 skills, 161 refs
```

## ② 解出与登记的数量（只增，0 覆盖 / 0 删除）

导出命令（既有入口，只增）：

```
python tools/local-extract/extract.py --only fx \
  --game "E:\Hypergryph Launcher\games\Arknights\Arknights_Data\StreamingAssets\AB\Windows" \
  --fx-keys "<277 keys>" --fx-add-only
→ fx: 276 prefabs, 472 textures, 120 meshes …; done: 1342 files extracted
```

（277 − 1 = 276：`folnic_skill_02_start` 此前已在索引里，`--fx-add-only` 不重导，原条目一字未动。）

| 项目 | 改前 | 改后 | 增量 |
|---|---|---|---|
| `fx/index.json` `prefabs` | 4812 | **5088** | **+276** |
| `fx/textures.json` `textures` | 3678 | **3807** | **+129** |
| `data/local-fx.json` `fx/mesh` | 1302 | **1362** | **+60** |
| `data/local-fx.json` 条目总数 | 9808 | **10273** | **+465**（prefab 4826→5102 / tex 3678→3807 / mesh 1302→1362） |
| `fx/index.json` `units` | 524 | **544** | **+20** |
| `fx/index.json` `skins` | 518 | **538** | **+20**（默认皮肤挂点，不是 `@skin` unit） |
| `fx/index.json` `skills` | 608 | **644** | **+36**（另 3 个同 key 同内容，跳过） |
| `fx/index.json` `projectiles` | 562 | **583** | **+21** |
| 磁盘新文件 | — | — | **593 个 / 9.13 MB**（276 prefab + 129 tex + 128 tex-half + 60 mesh） |

逐表逐 key 比对（`integrity.json`：对每张表列出 added/removed/changed，同 key 不同内容即拒写）：
`units / skins / skills / projectiles / prefabs / textures` 与 `fx/prefabs`、`fx/tex`、`fx/mesh` 三组的
**removed 0 / changed 0**，`problems: []`。`data/local-fx.json` 与 `public/data/local-fx.json` 在
`sync-static-web` 之后字节相同（1,261,683 B）。

`units[<charId>]` 形状与 B0/既有条目一致：`kind/prefab/rootClass/modes/startEffect/deadEffect/graphic/skills/
talents/abilities/talentKeys/projectiles/refs/skin`；modes 的攻击行/技能行只保留客户端 prefab 里真有名字的键
（`fix_rows` / `fix_attack` 的既有语义）；挂点写在 `skins[<charId>]`（`source: chararts/<charId>.ab defaultskin`）。

## ③ 0 悬空证据（`verify.txt`，逐 unit → refs → prefab 描述文件 → textures/mesh → 磁盘 → skills/挂点）

```
char_002_amiya [charpack/char_002_amiya.ab] 3 modes, 3 skills, 4 projectiles, 16 effect keys -> 16 prefabs / 43 texture refs / 8 mesh refs, 5 mount points (chararts/char_002_amiya.ab defaultskin) - all resolve
char_109_fmout [charpack/char_109_fmout.ab] 2 modes, 2 skills, 0 projectiles, 8 effect keys -> 8 prefabs / 24 texture refs / 7 mesh refs, 4 mount points (chararts/char_109_fmout.ab defaultskin) - all resolve
char_133_mm [charpack/char_133_mm.ab] 2 modes, 2 skills, 0 projectiles, 5 effect keys -> 5 prefabs / 15 texture refs / 3 mesh refs, 3 mount points (chararts/char_133_mm.ab defaultskin) - all resolve
char_135_halo [charpack/char_135_halo.ab] 2 modes, 2 skills, 2 projectiles, 12 effect keys -> 12 prefabs / 49 texture refs / 11 mesh refs, 4 mount points (chararts/char_135_halo.ab defaultskin) - all resolve
char_193_frostl [charpack/char_193_frostl.ab] 2 modes, 2 skills, 2 projectiles, 10 effect keys -> 10 prefabs / 20 texture refs / 4 mesh refs, 3 mount points (chararts/char_193_frostl.ab defaultskin) - all resolve
char_198_blackd [charpack/char_198_blackd.ab] 1 modes, 2 skills, 0 projectiles, 4 effect keys -> 4 prefabs / 10 texture refs / 2 mesh refs, 2 mount points (chararts/char_198_blackd.ab defaultskin) - all resolve
char_215_mantic [charpack/char_215_mantic.ab] 3 modes, 2 skills, 0 projectiles, 12 effect keys -> 12 prefabs / 19 texture refs / 15 mesh refs, 2 mount points (chararts/char_215_mantic.ab defaultskin) - all resolve
char_218_cuttle [charpack/char_218_cuttle.ab] 2 modes, 2 skills, 2 projectiles, 12 effect keys -> 12 prefabs / 24 texture refs / 7 mesh refs, 3 mount points (chararts/char_218_cuttle.ab defaultskin) - all resolve
char_219_meteo [charpack/char_219_meteo.ab] 1 modes, 2 skills, 1 projectiles, 9 effect keys -> 9 prefabs / 20 texture refs / 5 mesh refs, 4 mount points (chararts/char_219_meteo.ab defaultskin) - all resolve
char_230_savage [charpack/char_230_savage.ab] 1 modes, 2 skills, 0 projectiles, 5 effect keys -> 5 prefabs / 11 texture refs / 3 mesh refs, 3 mount points (chararts/char_230_savage.ab defaultskin) - all resolve
char_243_waaifu [charpack/char_243_waaifu.ab] 3 modes, 2 skills, 0 projectiles, 8 effect keys -> 8 prefabs / 25 texture refs / 9 mesh refs, 2 mount points (chararts/char_243_waaifu.ab defaultskin) - all resolve
char_260_durnar [charpack/char_260_durnar.ab] 3 modes, 3 skills, 0 projectiles, 9 effect keys -> 9 prefabs / 20 texture refs / 5 mesh refs, 4 mount points (chararts/char_260_durnar.ab defaultskin) - all resolve
char_271_spikes [charpack/char_271_spikes.ab] 3 modes, 2 skills, 2 projectiles, 10 effect keys -> 10 prefabs / 24 texture refs / 6 mesh refs, 4 mount points (chararts/char_271_spikes.ab defaultskin) - all resolve
char_304_zebra [charpack/char_304_zebra.ab] 2 modes, 2 skills, 0 projectiles, 8 effect keys -> 8 prefabs / 24 texture refs / 8 mesh refs, 3 mount points (chararts/char_304_zebra.ab defaultskin) - all resolve
char_345_folnic [charpack/char_345_folnic.ab] 2 modes, 2 skills, 2 projectiles, 8 effect keys -> 8 prefabs / 23 texture refs / 11 mesh refs, 3 mount points (chararts/char_345_folnic.ab defaultskin) - all resolve
char_348_ceylon [charpack/char_348_ceylon.ab] 2 modes, 2 skills, 1 projectiles, 5 effect keys -> 5 prefabs / 18 texture refs / 6 mesh refs, 3 mount points (chararts/char_348_ceylon.ab defaultskin) - all resolve
char_355_ethan [charpack/char_355_ethan.ab] 3 modes, 2 skills, 0 projectiles, 6 effect keys -> 6 prefabs / 15 texture refs / 7 mesh refs, 3 mount points (chararts/char_355_ethan.ab defaultskin) - all resolve
char_4004_pudd [charpack/char_4004_pudd.ab] 2 modes, 2 skills, 2 projectiles, 9 effect keys -> 9 prefabs / 25 texture refs / 7 mesh refs, 4 mount points (chararts/char_4004_pudd.ab defaultskin) - all resolve
char_4045_heidi [charpack/char_4045_heidi.ab] 3 modes, 2 skills, 0 projectiles, 9 effect keys -> 9 prefabs / 22 texture refs / 5 mesh refs, 3 mount points (chararts/char_4045_heidi.ab defaultskin) - all resolve
char_4119_wanqin [charpack/char_4119_wanqin.ab] 3 modes, 3 skills, 0 projectiles, 8 effect keys -> 8 prefabs / 39 texture refs / 7 mesh refs, 2 mount points (chararts/char_4119_wanqin.ab defaultskin) - all resolve [skill alias {'skcom_assist_cost': 'skchr_wanqin_1'}]

all 20 units: 173 unit refs, 161 distinct keys
all fx references of the 20 entries resolve to files on disk
```

校验覆盖：每个 `refs` 键 → `index.prefabs` → `prefabs/<key>.json` 描述文件存在 → 它的 `textures` 每个键在
`textures.json` 且 webp（含 half）在磁盘 → 它的 `meshes` 每个键在 `local-fx` 的 `fx/mesh` 且 json 在磁盘；另有
每个 `unit.skills` 键 → `index.skills`（或 `skillAliases` 目标）；每个 `projectiles` → `index.projectiles` 且其
`effects` 全在 `prefabs`。任一不符即退出码 1（本次为 0，`verify.txt` 落盘）。

## ④ coverage 与测试（原文）

`node tools/assets/coverage.mjs --fx --files` → **fileErrors 0**；退出码仍为 1，来自既有 roster 缺口：

```
改前：
第二期下半: 1267 records, 38 with missing assets
第二期上半: 941 records, 0 with missing assets
第一期下半: 785 records, 63 with missing assets
第一期上半: 771 records, 63 with missing assets

改后：
第二期下半: 1267 records, 26 with missing assets
第二期上半: 941 records, 0 with missing assets
第一期下半: 785 records, 15 with missing assets
第一期上半: 771 records, 15 with missing assets
```

| | 改前 | 改后 | 差 |
|---|---|---|---|
| 第二期下半 | 38 | **26** | −12 |
| 第二期上半 | 0 | **0** | 0 |
| 第一期下半 | 63 | **15** | −48 |
| 第一期上半 | 63 | **15** | −48 |
| 缺口行合计（`coverage-*.json`） | 164 | **56** | **−108** |
| fileErrors | 0 | **0** | 0 |

**−108 的逐项构成**（改前所有缺口行都只缺 `fx` 一项，`missing = ['fx']`；`coverage.mjs` 的 `opChecks` 让
operator 行与 chess 行共用 `fx.units[<charId>]` 的判断，所以一名干员会同时修好 operator 行和它的棋格行）：

- **operator 行 36** = 20 名 + 其中 16 名在第二个版本集里再各 1 行：`char_219_meteo` / `char_193_frostl` /
  `char_260_durnar` / `char_002_amiya` 只出现在第二期下半（各 1 行 = 4），其余 16 名同时出现在第一期上/下半
  （各 2 行 = 32）。
- **chess 行 72** = 每名干员 2 个棋格（`_a`/`_b`）× 出现版本数：上述 4 名 × 2 = 8，其余 16 名 × 4 = 64。
- 改前预测的那 108 行与改后实测消失的 108 行**完全相等**（逐行比对 0 残留）；本批 20 名干员不再出现在
  `missing` 里；其余缺口（`char_4231_clemnt`、`char_4220_kormr`、`char_4218_aigis`、`char_4219_yukari`、
  `char_4183_mortis`、`char_4184_dolris`、`char_4185_amoris`、`char_4186_tmoris`、`char_422_aurora`、
  `char_449_glider`、`char_473_mberry`、token 2、enemy 12）一条未动。

指定测试（原文）：

```
node --test test/render/vfx-index2.test.js test/render/vfx-skillfx.test.js test/render/vfx-effect.test.js
ℹ tests 69  ℹ suites 14  ℹ pass 69  ℹ fail 0  ℹ duration_ms 249.5246

node --test test/assets.test.js
ℹ tests 57  ℹ suites 9  ℹ pass 57  ℹ fail 0  ℹ duration_ms 10128.6098

node --test test/data.test.js
ℹ tests 37  ℹ suites 0  ℹ pass 37  ℹ fail 0  ℹ duration_ms 5563.7707

npm run typecheck
> tsc --noEmit --checkJs -p jsconfig.json        （无输出，exit 0）

node tools/sync-static-web.mjs
[sync-static-web] Sync complete: public/ is now fully self-contained!
```

附带跑了整个 `test/render/*.test.js`（1151 项）：**11 项失败，全部与本批无关、改前就失败**——把
`fx/index.json`、`fx/textures.json`、`local-fx.json` 换回本批改前备份再跑同一批文件，仍是**同样的 11 项**
（`logs/t-render-baseline.log`），换回后四份文件 sha256 与本批产物逐字节相同。失败名单：`board3d-extract`
（`crate: mesh/trap_110/TX_trap_1105_accrate`）、`boardart`（sim fx kind 字面量）、`feedback2-enemy-attack-clip`×2、
`impostor-bounds`、`issue25-downback`、`prep-skins`、`skin-presentation`×3、`vfx-reported031`。

## ⑤ 真浏览器抽查 3 名（`ofx.spawn` 实测键名 + 截图）

`PORT=3181 node server/index.js` + `http://127.0.0.1:3181/dev/fx-viewer.html?skilldemo=<charId>&s=<slot>&panel=0`，
包 `window.__fx.ofx.spawn` 记录键名；用查看器自带的 Puppeteer 钩子手动步进
（`stopTicker()` → `skillDemo(unit,{s,manual:true})` → `skillCmd('on')` → 18 帧 → `skillCmd('attack')` → N 帧 →
`render()`），并用 `liveKeys(true)` 复核“正在播”。（共享浏览器窗口的 rAF 在后台被暂停、`ofx.time` 不前进，
所以只能手动步进——这正是查看器注释里给测试用的同一套钩子。）

| 单位 | skill（`s` 下标 → 客户端 prefab） | 实测 `ofx.spawn` 键（`liveKeys` 正在播的是其中几个） | 峰值粒子 |
|---|---|---|---|
| `char_135_halo` 星源 | `s=1` → `skchr_halo_2` | `halo_skill_02_buff`, `halo_skill_02_begin`, `halo_skill_02_trail`, `halo_skill_02_hit` | 110 |
| `char_002_amiya` 阿米娅 | `s=1` → `skchr_amiya_3` | `amiya_skill_03_buff`, `amiya_skill_03_buff_02`, `amiya_skill_03_start`, `amiya_skill_03_trail`, `amiya_skill_03_hit` | 37 |
| `char_271_spikes` 芳汀 | `s=1` → `skchr_spikes_2` | `spikes_skill_02_buff`, `spikes_skill_02_start`, `spikes_attack_01_trail`, `spikes_skill_02_hit` | 32 |

（`s` 是**该 unit `skills` 键排序后的下标**，不是技能序号：所以 `skchr_halo_2` / `skchr_amiya_3` 落在 s=1。）

**截图**（2374×1204 视口截屏，按单位格与假人格裁成 1040×660，未做任何画面修饰；`handoff/shots/`）：

| 文件 | 内容 | SHA256 |
|---|---|---|
| `b1-halo-s2.png` | 星源 S2：蓝色光环 + buff/begin，命中爆点在假人身上 | `E55C8876115D9CE6B228475E5018BBD325C9DEAC09372C439024A5390D495E12` |
| `b1-amiya-s3.png` | 阿米娅 S3：暗红扇形/尖刺 + 假人处红色星爆 | `4DF6EBE7A45BCF2FF48753ABCB543B3968FB9B414A7A2E50DAE2F21CED8D62BB` |
| `b1-spikes-s2.png` | 芳汀 S2：绿色菱形符阵 + 光环，假人处菱形命中框 | `430C35A1AA990A5E30515075465F31AE2888B27A7120760A13F6149BC03F3F72` |

## ⑥ 跳过的键与原因

**提取阶段 0 跳过**：277 个 key 全部在客户端找到、全部导出并登记（`integrity.json` 的
`batchKeysMissing: []`、`batchKeysOnDisk: 277`）。没有任何“客户端找不到 → 猜名”的情况。

登记了但**默认 unit 不引用**的 128 个 key（不是跳过，是“已就位、暂无消费方”，逐条列在
`units-report.json` 的 `unreferencedKeys`）：

1. **109 个皮肤变体键**（`_epoque#19/#24/#25/#41/#42`、`_summer#20/#22`、`_sweep#1`、`_winter#2`、
   `_unveiling#1`、`_whirlwind#2`、`_wild#6` 等）——皮肤专属 prefab；按指令本批只做默认 unit、皮肤留后续批次，
   所以先导出登记，等皮肤 unit 接入时按客户端 `_replaceEffectPairs` 表引用。
2. **14 个客户端调试 prefab**（全在 `amiya.ab`）：`amiya_attack_01_hit_test#1`、
   `amiya_attack_01_start_yuan_test#1`、`amiya_attack_01_start_back_yuan_test#1`、`amiya_attack_01_trail_test#1`、
   `amiya_skill_02_buff_test#1`、`amiya_skill_02_buff_02_left_test#1`、`amiya_skill_02_buff_02_right_test#1`、
   `amiya_skill_02_hit_test#1`、`amiya_skill_02_trail_test#1`、`amiya_skill_03_buff_test#1`、
   `amiya_skill_03_buff_02_test#1`、`amiya_skill_03_hit_test#1`、`amiya_skill_03_start_test#1`、
   `amiya_skill_03_trail_test#1` —— 官方 bundle 里的 `_test#1` 开发用 prefab，没有任何 charpack/skill 引用。
3. **5 个默认皮肤里“存在但无人引用”的键**（客户端 prefab 里 0 次出现，逐键计数见 `logs/`）：
   `fmout_skill_02_hit`（远山 S2 只有 buff/range，无 hit 行）、`folnic_skill_02_hit`（亚叶 S2 无 hit 行）、
   `halo_skill_01_buff`、`halo_skill_02_buff_02`、`heidi_birth_01_start_02`（海蒂用的是 `birth_01_start_01`）。
   按“不猜”的要求，只导出登记、不硬塞进任何 unit 行。

本批**没有做**的部分（与指令一致，留后续批次）：

4. **皮肤 unit（`<charId>@<skin>`）**：`skins` 表只新增 20 条**默认皮肤挂点**（`chararts/<charId>.ab
   defaultskin`），没有皮肤 unit、没有皮肤特效映射。
5. **6 个模组/装备特效键**（`uniequip_002_meteo_01`、`_pudd_01`、`_cuttle_01`、`_waaifu_01`、`_ceylon_01`、
   `_fmout_01`）：它们在 `battle/prefabs/effects/uniequip.ab`，不属于这 20 个干员 bundle，因此不在 277 之内；
   需要时按模组批次单独取。
6. **棋格可视化**（`chess_*` 立绘/模型）未改：本批只补 fx（roster 的 chess 行是被 `fx.units[charId]` 连带修好的）。

## 回滚

改前三份清单在仓库外：`E:\Workbox\_unpack\b1\backup\{index,textures,local-fx,public-local-fx}.json`
（`index.json` 6,861,598 B / `textures.json` 915,444 B / `local-fx.json` 1,155,651 B）；本批产物在
`E:\Workbox\_unpack\b1\after\` 也留了一份（含 `hashes.txt`）。回滚 = 把 `index.json`/`textures.json` 拷回
`public/assets/local/fx/`、`local-fx.json` 拷回 `data/` 与 `public/data/`，删掉本轮新增的 593 个
`public/assets/local/fx/{prefabs,tex,mesh}` 新文件（清单里已无引用），再 `node tools/sync-static-web.mjs`。

`data/assets.json` 由 `fetch-assets` 重新生成：本批对 20 名干员的条目**内容零改动**（逐条深比较 deep-equal），
其余差异是工作区既有未提交改动（178 条仅键序差异 + 3 名早前批次新增干员 `char_4244_tocka`/`char_4246_dminon`/
`char_4247_oxi` 的既有差异）。无 git 写（只 `git add` 了本目录与三张截图，未 commit）；临时脚本（爬取/合并/校验）
用完已删，只留产物与日志在 `handoff/fx-b1-ops20/`。

`logs/` 被 `.gitignore` 的 `logs/` 规则排除（与 B0 同），因此 §①§④ 引用的 `logs/*.log` 只在本地；入库的是
`SUMMARY.md`、`verify.txt`、`units-report.json`、`merge-report.json`、`integrity.json`、`coverage-{before,after}.json`。

