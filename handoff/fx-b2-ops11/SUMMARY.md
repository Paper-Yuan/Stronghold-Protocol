# B2 — 13 名干员官方战斗特效接入（默认 unit，2026-11-01）

客户端 `E:\Hypergryph Launcher\games\Arknights`（`Arknights_Data\StreamingAssets\AB\Windows`，
`26-10-20-11-10-38-04170990`，与 B0 / B1 同一版本）。缺口来源 `E:\Workbox\_unpack\fx-gap\gap.json`
`batches.operators[1]`：**13 个 id、510 个 key**。其中 `char_4217_makoto`（90 key）与 `char_4182_oblvns`
（63 key）在 **B0** 已做完（`handoff/fx-b0-makoto-oblvns/SUMMARY.md`，两个 bundle 共 153 key 早已在索引里），
按指令跳过，故本批实际接入 **11 名干员、357 个 key**（357 + 153 = 510，逐 bundle 去重求和，无交集）。

> 为什么 batch[1] 里还列着 B0 的两名：`gap.json`（17:42 生成）基于**B0 合并前**的基线，所以仍把
> makoto/oblvns 记成缺口；`coverage` 的实时缺口里已经没有它们（本批改前快照 `coverage-before.json` 里
> 只有这 11 名 operator 行），见 §④。

成法完全照 B0/B1：`fx.crawl_units()` 客户端实读 units/skins/skills/projectiles → 合并进 `fx/index.json`
（逐 key 只增，同 key 不同内容拒写）→ `extract.py --only fx --fx-keys … --fx-add-only` →
`fetch-assets --offline --add-only` → `inject-skins-assets` → `inject-skin-voices` → `sync-static-web`。
本批**只做干员默认 unit**；`@skin` 皮肤 unit 留后续批次，但皮肤变体 prefab 照 B1 做法**登记不挂载**（§⑥）。

## ① 11 名干员与各自键数（跳过 2 名见上）

| # | charId | 名字 | effect bundle | 键 | modes | skills（客户端 prefab） | 挂点 | 本 unit 引用键 | 未引用 |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `char_4183_mortis` | 若叶睦 | `mortis.ab` | 20 | Default/Stand/S1/S2 | skchr_mortis_1, skchr_mortis_2 | 2 | 10 | 10 |
| 2 | `char_4184_dolris` | 三角初华 | `dolris.ab` | 19 | Default/S1/S2 | skchr_dolris_1, skchr_dolris_2 | 2 | 9 | 10 |
| 3 | `char_4185_amoris` | 祐天寺若麦 | `amoris.ab` | 48 | Default/S1/S2 | skchr_amoris_1, skchr_amoris_2 | 2 | 19 | 29 |
| 4 | `char_4186_tmoris` | 八幡海铃 | `tmoris.ab` | 24 | Default/S1 | skchr_tmoris_1, skchr_tmoris_2 | 2 | 9 | 15 |
| 5 | `char_4218_aigis` | 埃癸斯 | `aigis.ab` | 87 | Default/S1_Landing/S1/S1_TakeOff | skchr_aigis_1, skchr_aigis_2 | 20 | 32 | 55 |
| 6 | `char_4219_yukari` | 岳羽由加莉 | `yukari.ab` | 45 | Default | skchr_yukari_1, skchr_yukari_2 | 4 | 18 | 28 |
| 7 | `char_4220_kormr` | 虎狼丸 | `kormr.ab` | 22 | Start/Default | **（无）** 见 §⑥.4 | 2 | 9 | 13 |
| 8 | `char_422_aurora` | 极光 | `aurora.ab` | 9 | Default/S1/S2 | skchr_aurora_1, skchr_aurora_2 | 3 | 9 | 0 |
| 9 | `char_4231_clemnt` | 克莱门莎 | `clemnt.ab` | 27 | Default/S2/S2[Down]/S3/S3[Down] | skchr_clemnt_1, skchr_clemnt_2, skchr_clemnt_3 | 3 | 20 | 7 |
| 10 | `char_449_glider` | 蜜莓 | `glider.ab` | 37 | Default/S2 | skchr_glider_1, skchr_glider_2 | 4 | 10 | 27 |
| 11 | `char_473_mberry` | 桑葚 | `mberry.ab` | 19 | Default/S2 | skchr_mberry_1, skchr_mberry_2 | 4 | 6 | 13 |
| | **合计** | | **11 bundle** | **357** | | **21 skill 条目（21 新）** | | **151（151 个不同键）** | **207** |

（“挂点”= `skins[<charId>].points` 的点数，来源 `chararts/<charId>.ab defaultskin`；“未引用”= 该 bundle 的
key 里，默认 unit 的 `refs` 没直接指向的，逐条列在 `unreferenced.json`，分类见 §⑥。）

**skills 以客户端 prefab 为准，0 悬空**：11 名干员在 `data/chess.json`＋`data/backups.json`（含各 `versions/`
副本与 `forms` 补位/自选形态）里的每个 `prefabId` 全部落进 `units[<charId>].skills`，逐条对照见
`skillmap.json`（21 条，`dangling: []`）。本批**没有**任何 `overridePrefabKey` 别名（`skillAliases` 全空），
与 B1 的两处别名不同。

爬取日志（`fx.crawl_units()`，一次只爬这 11 个 charId）：

```
fx: 23354 effect prefabs in the client (26-10-20-11-10-38-04170990), 1379 bundle CABs scanned
fx: 21 skills: 19 with effect roles, 1 drawn by the mode they switch to only, 1 without effects; 0 name keys no role places; 10 modes found by name (1884 buff templates with effects)
fx: char: talents of 4 units (5 keys, 6 nodes), abilities of 4 units (common 1, general 8, trait 0); when: None 3, deploy 1, passive 10, toggle 1; 3 with template triggers
wrote crawl: 11 units, 11 skins, 22 projectiles, 21 skills, 151 refs
```

## ② 解出与登记的数量（只增：0 覆盖 / 0 删除）

导出命令（既有入口，只增）：

```
python tools/local-extract/extract.py --only fx \
  --game "E:\Hypergryph Launcher\games\Arknights\Arknights_Data\StreamingAssets\AB\Windows" \
  --out public/assets/local --fx-keys "<357 keys>" --fx-add-only
→ fx: 357 prefabs, 677 textures, 138 meshes, 555 units, 605 projectiles, 665 skills
  → public\assets\local\fx (243.8 MB), data/local-fx.json (10820 entries, 1.34 MB)
→ done: 1844 files extracted
```

（357 个 key 全部新导出：`index.prefabs` 里一个都不存在，与 B1 有一处已存在的情况不同。677/138 是**引用到的**
纹理/网格数，真正新增落在清单里的是 149 / 41 —— 其余此前已被别的 prefab 导出过。）

| 项目 | 改前 | 改后 | 增量 |
|---|---|---|---|
| `fx/index.json` `prefabs` | 5088 | **5445** | **+357** |
| `fx/textures.json` `textures` | 3807 | **3956** | **+149** |
| `data/local-fx.json` `fx/mesh` | 1362 | **1403** | **+41** |
| `data/local-fx.json` 条目总数 | 10273 | **10820** | **+547**（prefab 5102→5459 / tex 3807→3956 / mesh 1362→1403） |
| `fx/index.json` `units` | 544 | **555** | **+11** |
| `fx/index.json` `skins` | 538 | **549** | **+11**（默认皮肤挂点，不是 `@skin` unit） |
| `fx/index.json` `skills` | 644 | **665** | **+21** |
| `fx/index.json` `projectiles` | 583 | **605** | **+22** |
| 磁盘新文件 | — | — | **689 个**（357 prefab + 149 tex + 142 tex-half + 41 mesh）；`public/assets/local/fx` 现 14708 文件 / 243.8 MB |

逐表逐 key 比对（`integrity.json`，对每张表列出 added/removed/changed；同 key 不同内容即拒写）：
`units / skins / skills / projectiles / prefabs / textures` 与 local-fx 的 `fx/prefabs`、`fx/tex`、`fx/mesh`
三组 **removed 0 / changed 0**，`problems: []`。`data/local-fx.json` 与 `public/data/local-fx.json` 在
`sync-static-web` 之后**字节相同**（1,335,773 B），`data/assets.json` 与 `public/data/assets.json` 也字节相同。

`units[<charId>]` 形状与 B0/B1 一致：`kind/prefab/rootClass/modes/startEffect/deadEffect/graphic/skills/talents/
abilities/talentKeys/projectiles/refs/skin`；另有 4 名带 `talents`（dolris / kormr / aurora / clemnt，共 5 key、
6 个节点），4 名带 `abilities`（mortis / dolris / aigis / clemnt，common 1 / general 8 / trait 0），全部按客户端
prefab 实读，不是命名猜测。

## ③ 0 悬空证据（`verify.txt`，逐 unit → refs → prefab 描述文件 → textures/mesh → 磁盘 → skills/挂点）

```
char_4183_mortis [charpack/char_4183_mortis.ab] 4 modes, 2 skills, 0 projectiles, 10 effect keys -> 10 prefabs / 31 texture refs / 4 mesh refs, 2 mount points (chararts/char_4183_mortis.ab defaultskin) - all resolve
char_4184_dolris [charpack/char_4184_dolris.ab] 3 modes, 2 skills, 0 projectiles, 9 effect keys -> 9 prefabs / 45 texture refs / 8 mesh refs, 2 mount points (chararts/char_4184_dolris.ab defaultskin) - all resolve
char_4185_amoris [charpack/char_4185_amoris.ab] 3 modes, 2 skills, 5 projectiles, 19 effect keys -> 19 prefabs / 26 texture refs / 4 mesh refs, 2 mount points (chararts/char_4185_amoris.ab defaultskin) - all resolve
char_4186_tmoris [charpack/char_4186_tmoris.ab] 2 modes, 2 skills, 0 projectiles, 9 effect keys -> 9 prefabs / 30 texture refs / 7 mesh refs, 2 mount points (chararts/char_4186_tmoris.ab defaultskin) - all resolve
char_4218_aigis [charpack/char_4218_aigis.ab] 4 modes, 2 skills, 1 projectiles, 32 effect keys -> 32 prefabs / 171 texture refs / 20 mesh refs, 20 mount points (chararts/char_4218_aigis.ab defaultskin) - all resolve
char_4219_yukari [charpack/char_4219_yukari.ab] 1 modes, 2 skills, 1 projectiles, 18 effect keys -> 18 prefabs / 73 texture refs / 18 mesh refs, 4 mount points (chararts/char_4219_yukari.ab defaultskin) - all resolve
char_4220_kormr [charpack/char_4220_kormr.ab] 2 modes, 0 skills, 0 projectiles, 9 effect keys -> 9 prefabs / 40 texture refs / 8 mesh refs, 2 mount points (chararts/char_4220_kormr.ab defaultskin) - all resolve
char_422_aurora [charpack/char_422_aurora.ab] 3 modes, 2 skills, 0 projectiles, 9 effect keys -> 9 prefabs / 21 texture refs / 10 mesh refs, 3 mount points (chararts/char_422_aurora.ab defaultskin) - all resolve
char_4231_clemnt [charpack/char_4231_clemnt.ab] 5 modes, 3 skills, 0 projectiles, 20 effect keys -> 20 prefabs / 148 texture refs / 23 mesh refs, 3 mount points (chararts/char_4231_clemnt.ab defaultskin) - all resolve
char_449_glider [charpack/char_449_glider.ab] 2 modes, 2 skills, 2 projectiles, 10 effect keys -> 10 prefabs / 14 texture refs / 2 mesh refs, 4 mount points (chararts/char_449_glider.ab defaultskin) - all resolve
char_473_mberry [charpack/char_473_mberry.ab] 2 modes, 2 skills, 1 projectiles, 6 effect keys -> 6 prefabs / 20 texture refs / 4 mesh refs, 4 mount points (chararts/char_473_mberry.ab defaultskin) - all resolve

all 11 units: 151 unit refs, 151 distinct keys
all fx references of the 11 entries resolve to files on disk
```

校验覆盖：每个 `refs` 键 → `index.prefabs` → `prefabs/<key>.json` 描述文件存在 → 它的 `textures` 每个键在
`textures.json` 且 webp（含 half）在磁盘 → `meshes` 每个键在 local-fx 的 `fx/mesh` 且 json 在磁盘；另有
**prefab 之间的链式引用**（描述文件的 `refs`，例如 `amoris_skill_02_buff_01 → amoris_skill_02_range_01`）
全部落在 `index.prefabs`；每个 `unit.skills` 键 → `index.skills`（或 `skillAliases` 目标）；每个
`projectiles` → `index.projectiles` 且其 `effects` 全在 `prefabs`；每个 unit 至少有一个挂点。任一不符即退出码 1
（本次为 0）。

## ④ coverage 与测试（原文）

`node tools/assets/coverage.mjs --fx --files` → **fileErrors 0**（退出码仍为 1，来自既有 roster 缺口）：

```
改前（coverage-before.json）：
第二期下半: 1267 records, 26 with missing assets
第二期上半: 941 records, 0 with missing assets
第一期下半: 785 records, 15 with missing assets
第一期上半: 771 records, 15 with missing assets

改后（coverage-after.json）：
第二期下半: 1267 records, 2 with missing assets
第二期上半: 941 records, 0 with missing assets
第一期下半: 785 records, 6 with missing assets
第一期上半: 771 records, 6 with missing assets
```

**与本批预测值完全相等**（改前基线就是你给的 26 / 0 / 15 / 15）：

| | 改前 | 改后 | 预测 | 差 |
|---|---|---|---|---|
| 第二期下半 | 26 | **2** | 2 | −24 |
| 第二期上半 | 0 | **0** | 0 | 0 |
| 第一期下半 | 15 | **6** | 6 | −9 |
| 第一期上半 | 15 | **6** | 6 | −9 |
| 缺口行合计 | 56 | **14** | 14 | **−42** |
| fileErrors | 0 | **0** | 0 | 0 |

**−42 的逐项构成**（改前 56 行全部只缺 `fx` 一项，`missing = ['fx']`；`coverage.mjs` 的 `opChecks` 让
operator 行与 chess 行共用 `fx.units[<charId>]` 的判断，所以一名干员会同时修好 operator 行和它的 2 个棋格行）：

- **operator 行 14** = 第二期下半 8 名（mortis / dolris / amoris / tmoris / aigis / yukari / kormr / clemnt）
  + 第一期上/下半各 3 名（aurora / glider / mberry，每名两个版本各 1 行 = 6）。
- **chess 行 28** = 每名干员 2 个棋格 × 出现版本数：第二期下半 8×2 = 16，第一期上/下半 3×2×2 = 12。
- 14 + 28 = **42**，与改前预测逐行相等；改后剩下的 14 行**一条都不是本批干员**：
  `token_makoto_orpheus`、`token_makoto_thanatos`（第二期下半 2 行，token 批次）与 6 个敌人
  `enemy_1201_sfzhi / enemy_1249_lysdb / enemy_1254_lypa / enemy_1275_dwlock / enemy_1373_ltnhor_2 /
  enemy_1376_ltndru`（第一期上/下半各 6 行，敌人批次），一处未动。

指定测试（原文）：

```
node --test test/render/vfx-index2.test.js test/render/vfx-skillfx.test.js test/render/vfx-effect.test.js
ℹ tests 69  ℹ suites 14  ℹ pass 69  ℹ fail 0  ℹ duration_ms 262.1219

node --test test/assets.test.js
ℹ tests 57  ℹ suites 9  ℹ pass 57  ℹ fail 0  ℹ duration_ms 7796.2611

node --test test/data.test.js
ℹ tests 37  ℹ suites 0  ℹ pass 37  ℹ fail 0  ℹ duration_ms 5161.2182

npm run typecheck
> tsc --noEmit --checkJs -p jsconfig.json        （无输出，exit 0）

node tools/sync-static-web.mjs
[sync-static-web] Sync complete: public/ is now fully self-contained!

npm run golden
golden roster: 49 scenarios match · bonds: 46 · fields: 22 · matches: 21 · standins: 10 · diy: 146
ok · 91954 ms (jobs 4)                            （golden 零位移）
```

## ⑤ 真浏览器抽查 2 名（`ofx.spawn` 实测键名 + 截图）

`PORT=3181 node server/index.js` + `http://127.0.0.1:3181/dev/fx-viewer.html?skilldemo=<charId>&s=<slot>&panel=0`
（真 Chrome，puppeteer-core，`--use-angle=swiftshader`）。包 `window.__fx.ofx.spawn` 记录键名；用查看器自带的
Puppeteer 钩子手动步进（`stopTicker()` → 清场 → `skillDemo(unit,{s,manual:true})` → `skillCmd('on')` → 18 帧 →
`skillCmd('attack')` → 等 `stats().pending` 归零 → 逐帧 `step(1, 1/60)` + `render()`），**在粒子峰值那一帧截屏**
（共享浏览器窗口的 rAF 在后台会被暂停、`ofx.time` 不前进，所以只能手动步进 —— 这正是查看器注释里给测试用的同一套钩子）。

| 单位 | skill（`s` 下标 → 客户端 prefab） | 实测 `ofx.spawn` 键（18 次/5 次调用） | 峰值粒子 / 同时在播 |
|---|---|---|---|
| `char_4231_clemnt` 克莱门莎 | `s=2` → `skchr_clemnt_3` | `clemnt_skill_03_buff_01_l`, `clemnt_skill_03_buff_02`, `clemnt_skill_03_range`, `clemnt_skill_03_start_01`, `clemnt_skill_03_hit_01` | 120 / 5 |
| `char_4185_amoris` 祐天寺若麦 | `s=1` → `skchr_amoris_2` | `amoris_skill_02_buff_01`, `amoris_skill_02_start_01…08`, `amoris_skill_02_range_01`, `amoris_skill_02_hit_01`×4、`amoris_skill_02_hit_02`×4 | 379 / 18 |

（`s` 是**该 unit `skills` 键排序后的下标**：clemnt 的 3 个技能排序为 `_1,_2,_3`，所以 S3 落在 s=2；amoris 的
S2 落在 s=1。浏览器 console error 0 条。另跑了 `char_4218_aigis` S2（`s=1` → `skchr_aigis_2`，12 次 spawn：
`aigis_skill_02_start_f / _f_2 / _01…_05 / _04_f / _04_f_02` + `aigis_attack_01_start_f / _f_2 / _02` +
`aigis_attack_01_hit`，峰值 93 粒子）作为第三人复核，但画面只有两处白色爆闪，不如上面两张有说服力，故未留图。）

**截图**（2374×1204 视口截屏，按“非背景像素外扩 24px”裁切，未缩放、未做任何画面修饰；`handoff/shots/`）：

| 文件 | 内容 | 尺寸 | SHA256 |
|---|---|---|---|
| `b2-clemnt-s3.png` | 克莱门莎 S3：蓝色大光环 + 矩形范围框，假人处金蓝命中爆点 + 雨丝 | 854×562 | `C602889B594C54C30E5677EC53262D2A928C4D00453ABB85D72B0D2837FEF0A5` |
| `b2-amoris-s2.png` | 祐天寺若麦 S2：粉色范围框 + 三重环 buff，假人处红白大爆（8 次 spawn 叠出来的） | 1178×636 | `2974402C876A456756DB420A03B395FC48EDE9B1AC8F9CFC26AD0FBBC8A6E623` |

## ⑥ 跳过项与“已就位、暂无消费方”

**提取阶段 0 跳过**：357 个 key 全部在客户端找到、全部导出并登记（`integrity.json` 里 `prefabs` 的
`removed: [] / changed: []`，`added: 357`）。没有任何“客户端找不到 → 猜名”的情况。

登记了但**默认 unit 的 `refs` 不直接指向**的 207 个 key，逐条分类在 `unreferenced.json`：

1. **172 个皮肤变体键**（`_p3r#1`、`_avemujica#1`、`_nian#9/#10`、`_epoque#14/#17`）——皮肤专属 prefab；
   按指令本批只做默认 unit，皮肤留后续批次，所以先导出登记、等皮肤 unit 接入时按客户端
   `_replaceEffectPairs` 表引用。分布：mortis 10 / dolris 10 / amoris 28 / tmoris 12 / aigis 40 / yukari 23 /
   kormr 11（全 `#1`：p3r 或 avemujica）、glider 25（`#10` 13 + `#17` 12）、mberry 13（`#9` 7 + `#14` 6）。
2. **21 个由 prefab 链引用的键**（unit 的 `refs` 不含，但某个 prefab 描述文件的 `refs` 直接点名，运行时会
   spawn）：如 `amoris_skill_02_range_01 ← amoris_skill_02_buff_01`、`tmoris_skill_1_range_02 ←
   tmoris_skill_1_range_01`、`aigis_brith_02 ← aigis_brith_01`、以及 aigis S1 buff 的前/后（`_f`/`_b`）成对变体。
   （§⑤ 的 amoris 实测里 `amoris_skill_02_range_01` 确实被 spawn —— 这条链路是通的。）
3. **14 个客户端里“存在但无人引用”的键**（既不被 unit 引用、也不被任何 prefab 点名）：`tmoris_skill_2_debuff_01`、
   `aigis_skill_01_buff_08`、`aigis_skill_02_hit_03_04/05/06`、`yukari_heal`、`yukari_skill_02_buff_2`、
   `clemnt_skill_02_bullet_01/02`、`clemnt_skill_02_bullet_range_01`、`clemnt_skill_02_mark_02`、
   `clemnt_skill_02_mark_enemy`、`glider_attack_hit`、`glider_skill_01_start`。按“不猜”的要求只导出登记、不硬塞进任何 unit 行。
4. **`char_4220_kormr` 的 `skills` 是空 `{}` —— 客户端与官方表都没有它的技能 prefab**：`[uc]skills.ab` 里不存在
   `skchr_kormr_*`（`index.skills` 里 `kormr` 零命中），`data/chess.json`＋`backups.json` 里它也没有任何
   `prefabId`（`skillmap.json` 对它是 0 条），所以不是悬空，是**本来就没有技能行**；它的模式行（`Start` 的
   `kormr_attack_start_01_l`、`Default` 的 `kormr_attack_start_01_r` 等）与天赋 `1` 已按客户端挂上。
5. **皮肤 unit（`<charId>@<skin>`）**：本批没有建皮肤 unit，`skins` 表只新增 11 条默认皮肤挂点
   （`chararts/<charId>.ab defaultskin`）。
6. **token 2 个 / 敌人 12 行**（§④ 的剩余 14 行）：分别属 token 批次与敌人批次，本批未动。

## 回滚

改前三份清单在仓库外：`E:\Workbox\_unpack\b2\backup\{index,textures,local-fx,public-local-fx}.json`
（`index.json` 7,470,540 B / `textures.json` 979,146 B / `local-fx.json` 1,261,683 B，与改前
`public/data/local-fx.json` 字节相同）。回滚 = 把 `index.json`/`textures.json` 拷回 `public/assets/local/fx/`、
`local-fx.json` 拷回 `data/` 与 `public/data/`，删掉本轮新增的 689 个
`public/assets/local/fx/{prefabs,tex,mesh}` 新文件（清单里已无引用），再 `node tools/sync-static-web.mjs`。
本批产物在 `E:\Workbox\_unpack\b2\`（`crawl.json`、`crawl.log`、`extract.log`、`integrity.json` 等日志）。

`data/assets.json` 由 `fetch-assets` 重新生成：本批只新增 `public/assets/local/fx/**`，不进 `assets.json`
（fx 走 `fx/index.json` + `local-fx.json`）；11 名干员的 avatar/portrait/spine 条目**改前就在**（改前 coverage
里它们的 `avatar/portrait/clips` 全是 `ok`，只有 `fx` 一项 MISSING），改后逐条仍在。其余差异是工作区既有未提交改动。
无 git 写（只 `git add` 了本目录与两张截图，未 commit）；临时脚本（爬取/合并/校验/截屏/分类）不在仓库内，已删。
