# B3 — 皮肤特效第一批：20 套里的 16 套（官方映射表接入，2026-11-01）

客户端 `E:\Hypergryph Launcher\games\Arknights`（`Arknights_Data\StreamingAssets\AB\Windows`，
`26-10-20-11-10-38-04170990`，与 B0 / B1 / B2 同一版本）。缺口来源 `E:\Workbox\_unpack\fx-gap\gap.json`
`batches.skins[0]`：**20 个 skinId、345 个 `clientEffectKeys`**。其中 4 套（`char_002_amiya@epoque#4` /
`@winter#1`、`char_102_texas@epoque#7` / `@winter#1`）客户端的 `skinEffectKeys = 0`，皮肤战斗 prefab 里**也没有**
`CharacterSkinHooker` 表 —— 按指令跳过，不硬造键。实际接入 **16 套**。

成法照 `handoff/fx-b0-makoto-oblvns/SUMMARY.md` 三条：皮肤 unit = 默认 unit 深拷贝 + 客户端
`CharacterSkinHooker._replaceEffectPairs` 逐键替换（**不按后缀猜**）；`skins[<skinId>]` 的挂点从
`skinpack/<charId>.ab` 的皮肤战斗 prefab 实读；顺序 `merge → extract.py --only fx --fx-keys → fetch-assets
--offline --add-only → inject-skins-assets → inject-skin-voices → sync-static-web`。

本批**没有改任何代码**（`public/js/**` 零改动：B0 那 4 行 `unitKeyOf` 已在 `wiring.js` 里），只动 fx 索引与落盘资源。
重现脚本在 `handoff/fx-b3-skins16/merge-skins.py`（`--batch N` 可给 B4…B16 复用）、`verify-skins.mjs`（0 悬空取证）、
`check-skins.mjs`（真浏览器对照 + 截图）。

## ① 20 套名单（16 接入 / 4 跳过）

键数列：`gap` = `gap.json` 的 `skinEffectKeys`；`客户端` = 客户端 effects 索引里真正属于该皮肤的 prefab 数
（`<code>` 段 + `_<series>` 后缀）；`unit 键` = 该皮肤 unit 替换后实际引用的效果键数（= `units[skinId].refs`）。

| # | skinId | 名字 | 皮肤组 | gap | 客户端 | unit 键 | 挂点数（实读） | 假弹道 graphic |
|---|---|---|---|---|---|---|---|---|
| 1 | `char_002_amiya@epoque#4` | 见习联结者 | 忒斯特收藏/II | 0 | — | — | — | **跳过** |
| 2 | `char_002_amiya@winter#1` | 报童 | 忒斯特收藏/I | 0 | — | — | — | **跳过** |
| 3 | `char_003_kalts@boc#6` | 残余 | 斗争血脉/VI | 7 | 35 | 10 | 4（HeadPoint, HitPoint, MuzzlePoint, OriginMuzzle） | projectile_chr_kalts_graphic |
| 4 | `char_003_kalts@sale#14` | 时遗 | 忒斯特收藏/XVI | 7 | 37 | 10 | 4（HeadPoint, HitPoint, MuzzlePoint, OriginMuzzle） | projectile_chr_kalts_graphic |
| 5 | `char_010_chen@nian#2` | 岁红霞 | 0011制造/II | 20 | 20 | 21 | 4（EyePoint, HeadPoint, HitPoint, WeaponPoint） | — |
| 6 | `char_010_chen@sale#10` | 初晴 | 忒斯特收藏/XI | 22 | 22 | 21 | 4（EyePoint, HeadPoint, HitPoint, WeaponPoint） | — |
| 7 | `char_017_huang@as#1` | 爆裂菲林 | 音律联觉 | 19 | 19 | 21 | 3（HeadPoint, HitPoint, SpecialPoint0） | — |
| 8 | `char_017_huang@witch#5` | 易爆蓝焰 | 巫异盛宴/V | 24 | 24 | 21 | 3（HeadPoint, HitPoint, SpecialPoint0） | — |
| 9 | `char_1012_skadi2@boc#4` | 升华 | 斗争血脉/IV | 14 | 24 | 14 | 5（HeadPoint, HitPoint, SpecialPoint0, SpecialPoint1, SpecialPoint2） | — |
| 10 | `char_1012_skadi2@iteration#2` | 红女爵 | 命途迭代/II | 19 | 24 | 14 | 7（HeadPoint, HitPoint, SpecialPoint0…SpecialPoint4） | — |
| 11 | `char_1013_chen2@boc#6` | 万重山 | 斗争血脉/VI | 35 | 35 | 25 | 4（HeadPoint, HitPoint, MuzzlePoint, Special0） | — |
| 12 | `char_1013_chen2@summer#20` | 悠然假日 HD79 | 珊瑚海岸/XX | 41 | 41 | 25 | 7（HeadPoint, HitPoint, MuzzlePoint, Special0…Special3） | — |
| 13 | `char_1014_nearl2@epoque#17` | 复现荣光 | 时代/XVII | 22 | 24 | 18 | 5（HeadPoint, HitPoint, SpecialPoint0…SpecialPoint2） | — |
| 14 | `char_1016_agoat2@epoque#34` | 远行前的野餐 | 时代/XXXIV | 24 | 24 | 18 | 5（HeadPoint, HitPoint, Muzzle, SpecialPoint0, SpecialPoint2） | projectile_chr_agoat2_graphic, projectile_chr_agoat2_s1_graphic |
| 15 | `char_1016_agoat2@epoque#57` | 后来的故事 | 时代/LVII | 27 | 27 | 18 | 5（HeadPoint, HitPoint, Muzzle, OriginMuzzle, SpecialPoint1） | projectile_chr_agoat2_graphic, projectile_chr_agoat2_s1_graphic |
| 16 | `char_1019_siege2@epoque#50` | 光耀之途 | 时代/XLIX | 18 | 22 | 15 | 4（HeadPoint, HitPoint, SpecialPoint0, SpecialPoint1） | — |
| 17 | `char_102_texas@epoque#7` | 意志 | 时代/VII | 0 | — | — | — | **跳过** |
| 18 | `char_102_texas@winter#1` | 寒冬信使 | 寒武纪/I | 0 | — | — | — | **跳过** |
| 19 | `char_1020_reed2@epoque#30` | 博物 | 时代/XXX | 22 | 22 | 20 | 7（HeadPoint, HitPoint, Muzzle, OriginMuzzle, SpecialPoint0…SpecialPoint2） | projectile_chr_reed2_graphic, projectile_chr_reed2_s3_graphic |
| 20 | `char_1020_reed2@snow#8` | 闪焰之夜 | 冰原信使/VIII | 24 | 24 | 20 | 9（HeadPoint, HitPoint, Muzzle, OriginMuzzle, SpecialPoint0…SpecialPoint4） | projectile_chr_reed2_graphic, projectile_chr_reed2_s3_graphic |
| | **合计** | | | **345** | **424** | **291** | **80 个挂点** | **5 个 graphic 弹（6 套共用）** |

**345 vs 424 的差**（不是多造键，是 gap 的扫描范围窄）：`gap.json` 的 `skinEffectKeys` 只数了干员自己那份
effects bundle，而皮肤键也写在 **token / extra / `_B` 形态**的 bundle 里。例：`char_003_kalts@boc#6` 的 7 个
`kalts_*_boc#6` 之外，客户端还有 28 个 `token_kalts_*_boc#6`（凯尔希召唤物 Mon3tr 的皮肤特效，
官方表也把 `token_kalts_skill_0X_buff` 列进了 `_replaceEffectPairs`）；`skadi2` 多出 10 个 `extra_skadi2_*`；
`chen2` 的 10 个 `_B` 形态键。这 424 个都是客户端**真存在**的 prefab，全部登记（不登记就无法按名解析）。

## ② prefab / tex / mesh / index 增量（只增：0 覆盖 / 0 删除）

```
python tools/local-extract/extract.py --only fx \
  --game "E:\Hypergryph Launcher\games\Arknights\Arknights_Data\StreamingAssets\AB\Windows" \
  --out public/assets/local --fx-keys "<428 keys>" --fx-add-only
→ fx: pass 1: exporting 424 prefabs from 13 bundles (8 processes)
→ fx: 424 prefabs, 860 textures, 204 meshes, 571 units, 610 projectiles, 665 skills → public/assets/local/fx (265.8 MB),
  data/local-fx.json (11655 entries, 1.46 MB); index 0.7s, units 1.7s, prefabs 15.9s, total 18.5s
→ done: 2346 files extracted
```

（428 = 424 个新 prefab + 4 个 unit 引用到的通用键 `buff_stun` / `common_heal_hit_01` / `common_ resistance_01` /
`token_kalts_skill_03_start_08`，这 4 个早已登记，`--fx-add-only` 直接跳过；860 / 204 是**引用到的**纹理/网格数，
真正新增落清单的是 343 / 68。）

| 项目 | 改前 | 改后 | 增量 |
|---|---|---|---|
| `fx/index.json` `units` | 555 | **571** | **+16** |
| `fx/index.json` `skins` | 549 | **565** | **+16** |
| `fx/index.json` `projectiles` | 605 | **610** | **+5**（`*_graphic` 假弹道） |
| `fx/index.json` `skills` | 665 | 665 | 0（皮肤复用默认 skills 条目，只改 unit 自己的拷贝） |
| `fx/index.json` `prefabs` | 5445 | **5869** | **+424** |
| `fx/textures.json` `textures` | 3956 | **4299** | **+343** |
| `data/local-fx.json` `fx/mesh` | 1403 | **1471** | **+68** |
| `data/local-fx.json` 条目总数 | 10820 | **11655** | **+835**（prefab 5459→5883 / tex 3956→4299 / mesh 1403→1471） |
| 磁盘 `public/assets/local/fx/` | 14708 文件 / 243.8 MB | **15882 文件 / 253.5 MB** | **+1174 文件 / +9.7 MB**（424 prefab + 343 tex（+ half）+ 68 mesh） |

逐表逐 key 比对（`handoff/fx-b3-skins16/integrity.json`，同 key 不同内容即拒写：脚本遇冲突整轮拒写，本轮 0 冲突）：

```
units: 555 → 571 (+16), removed 0, changed 0
skins: 549 → 565 (+16), removed 0, changed 0
skills: 665 → 665 (+0), removed 0, changed 0
projectiles: 605 → 610 (+5), removed 0, changed 0
prefabs: 5445 → 5869 (+424), removed 0, changed 0
generic: 5 → 5 (+0), removed 0, changed 0
textures: 3956 → 4299 (+343), removed 0, changed 0
fx/prefabs: 5459 → 5883 (+424), removed 0, changed 0
fx/tex: 3956 → 4299 (+343), removed 0, changed 0
fx/mesh: 1403 → 1471 (+68), removed 0, changed 0

0 removed / 0 changed over index.json, textures.json and data/local-fx.json
```

`data/assets.json` 与 `public/data/assets.json` 在 `fetch-assets --offline --add-only` 后会被重算：与本批改前那份
（`E:\Workbox\_unpack\b3\backup\assets.json`）逐 key 相比 **chars 245→245、chars[].skins 281→281、skills 591→591、
audio 13→13，added 0 / removed 0**（只有内部计数与 URL 去重被刷新）。`data/backups.json`、`data/skins-installed.json`
在**本批开始前就已经是 modified**（工作树里更早的批次留下的），本批没有新增皮肤记录（`inject-skins-assets` 仍是 281 套）。

`skins[<skinId>]` 的形态（16 套同构）：`{source: "skinpack/<charId>.ab <charId>_<series>", graphic: <默认 unit 的
Graphic>, points: {<Point>: {front|back: {pos,bone,path,rot[,followRot]}}}}`，挂点由 `fx.skin_points()` 从
`skinpack/<charId>.ab` 里那份皮肤战斗 prefab 实读（例：`char_010_chen@nian#2` 4 个、
`char_1020_reed2@snow#8` 9 个，和默认 unit 的挂点数**不一样**，因为那是客户端皮肤 prefab 自己的骨骼点）。

`units[<skinId>]` 的形态（16 套同构）：默认 unit 的深拷贝，随后

1. 官方表逐键替换（大小写归一后 `toEffect` **100% 在客户端存在**，`toNotInClient = []`）；
2. `prefab` → `skinpack/<charId>.ab`、`skin` = skinId、`skinOf` = charId、`source` = `skinpack/… <prefab>`；
3. `_fakeProjectileConfigs` 的 `graphicProjectileKey` 登记进 `index.projectiles`（`main` / `effects` / behaviours
   里的键按同表再替换一遍），并把 unit 的 `projectiles` 列表换成 graphic 弹（见 ⑥.2 的边界）；
4. `refs` 保留替换结果，丢掉客户端没有的键（本轮 0 条被丢）。

## ③ 0 悬空的证据

`node handoff/fx-b3-skins16/verify-skins.mjs`（unit → modes/skills/talents/abilities/projectiles → prefab 描述文件 →
textures/mesh → 磁盘文件；`coverage.mjs --files` 只查“清单列的 URL 在不在”，这一支查“战斗会问的键有没有条目”）：

```
char_003_kalts@boc#6 [skinpack/char_003_kalts.ab] 4 modes, 3 skills, 1 projectiles, 10 effect keys → 10 prefabs / 95 texture refs / 23 mesh refs, 4 mount points — all resolve
char_003_kalts@sale#14 [skinpack/char_003_kalts.ab] 4 modes, 3 skills, 1 projectiles, 10 effect keys → 11 prefabs / 128 texture refs / 22 mesh refs, 4 mount points — all resolve
char_010_chen@nian#2 [skinpack/char_010_chen.ab] 1 modes, 3 skills, 0 projectiles, 21 effect keys → 21 prefabs / 201 texture refs / 36 mesh refs, 4 mount points — all resolve
char_010_chen@sale#10 [skinpack/char_010_chen.ab] 1 modes, 3 skills, 0 projectiles, 21 effect keys → 21 prefabs / 311 texture refs / 36 mesh refs, 4 mount points — all resolve
char_017_huang@as#1 [skinpack/char_017_huang.ab] 2 modes, 3 skills, 0 projectiles, 21 effect keys → 21 prefabs / 133 texture refs / 37 mesh refs, 3 mount points — all resolve
char_017_huang@witch#5 [skinpack/char_017_huang.ab] 2 modes, 3 skills, 0 projectiles, 21 effect keys → 21 prefabs / 177 texture refs / 28 mesh refs, 3 mount points — all resolve
char_1012_skadi2@boc#4 [skinpack/char_1012_skadi2.ab] 4 modes, 3 skills, 0 projectiles, 14 effect keys → 14 prefabs / 82 texture refs / 16 mesh refs, 5 mount points — all resolve
char_1012_skadi2@iteration#2 [skinpack/char_1012_skadi2.ab] 4 modes, 3 skills, 0 projectiles, 14 effect keys → 14 prefabs / 166 texture refs / 55 mesh refs, 7 mount points — all resolve
char_1013_chen2@boc#6 [skinpack/char_1013_chen2.ab] 5 modes, 3 skills, 2 projectiles, 25 effect keys → 27 prefabs / 259 texture refs / 61 mesh refs, 4 mount points — all resolve
char_1013_chen2@summer#20 [skinpack/char_1013_chen2.ab] 5 modes, 3 skills, 2 projectiles, 25 effect keys → 27 prefabs / 324 texture refs / 67 mesh refs, 7 mount points — all resolve
char_1014_nearl2@epoque#17 [skinpack/char_1014_nearl2.ab] 4 modes, 3 skills, 0 projectiles, 18 effect keys → 18 prefabs / 127 texture refs / 32 mesh refs, 5 mount points — all resolve
char_1016_agoat2@epoque#34 [skinpack/char_1016_agoat2.ab] 4 modes, 3 skills, 2 projectiles, 18 effect keys → 18 prefabs / 182 texture refs / 29 mesh refs, 5 mount points — all resolve
char_1016_agoat2@epoque#57 [skinpack/char_1016_agoat2.ab] 4 modes, 3 skills, 2 projectiles, 18 effect keys → 20 prefabs / 238 texture refs / 23 mesh refs, 5 mount points — all resolve
char_1019_siege2@epoque#50 [skinpack/char_1019_siege2.ab] 3 modes, 3 skills, 0 projectiles, 15 effect keys → 15 prefabs / 273 texture refs / 68 mesh refs, 4 mount points — all resolve
char_1020_reed2@epoque#30 [skinpack/char_1020_reed2.ab] 2 modes, 3 skills, 2 projectiles, 20 effect keys → 20 prefabs / 164 texture refs / 25 mesh refs, 7 mount points — all resolve
char_1020_reed2@snow#8 [skinpack/char_1020_reed2.ab] 2 modes, 3 skills, 2 projectiles, 20 effect keys → 22 prefabs / 270 texture refs / 45 mesh refs, 9 mount points — all resolve

16 skin units, 291 effect keys, 80 mount points; gap.json counts 345 client effect keys for the batch
all fx references of the batch's skin units resolve to files on disk
```

（4 套跳过的不在上表；`char_002_amiya@*` / `char_102_texas@*` 打印为 “not a skin unit of this batch (skipped)”。）

## ④ coverage 与测试（原文）

`node tools/assets/coverage.mjs --fx --files` → **fileErrors 0**（stderr 无 `missing FX file` 行，实测 0 条），
退出码仍是 1，来自既有的 roster 缺口，**行数与基线的 2/0/6/6 完全一致**（皮肤不是 roster 记录，所以本批不可能改变这四行）：

```
改前（= 上一批 B2 的 after）：第二期下半 1267 records, 2 with missing assets / 第二期上半 941, 0 / 第一期下半 785, 6 / 第一期上半 771, 6
改后：                        第二期下半 1267 records, 2 with missing assets / 第二期上半 941, 0 / 第一期下半 785, 6 / 第一期上半 771, 6
```

（`coverage-before.json` 是 `handoff/fx-b2-ops11/coverage-after.json` 的拷贝，即 B3 前的状态；`coverage-after.json`
是本轮 `--json=` 的输出。两者 roster 缺口行相同。）

```
node --test test/render/vfx-index2.test.js test/render/vfx-skillfx.test.js test/render/vfx-effect.test.js
ℹ tests 69  ℹ pass 69  ℹ fail 0

node --test test/assets.test.js
ℹ tests 57  ℹ pass 57  ℹ fail 0

node --test test/data.test.js
ℹ tests 37  ℹ pass 37  ℹ fail 0

node --test test/sync-static-web.test.js test/ui/skins-sync.test.js
ℹ tests 5  ℹ pass 5  ℹ fail 0

npm run typecheck
> tsc --noEmit --checkJs -p jsconfig.json        （无输出，exit 0）

npm run golden
golden roster: 49 scenarios match
golden bonds: 46 scenarios match
golden fields: 22 scenarios match
golden matches: 21 scenarios match
golden standins: 10 scenarios match
golden diy: 146 scenarios match
ok · 99377 ms (jobs 4)          ← 294 场景全部 match，零位移
```

`node tools/sync-static-web.mjs` → `Sync complete: public/ is now fully self-contained!`；
`data/assets.json` 与 `public/data/assets.json`、`data/local-fx.json` 与 `public/data/local-fx.json`、
`data/skins-installed.json` 与 `public/data/skins-installed.json` **字节相同**（SHA256 逐对相等）。
`inject-skins-assets` = 178 干员 / **281 套皮肤**、跳过 0；`inject-skin-voices` = 4 语言树 / **840 条 URL**（与 B1/B2 同值）。

**另外跑了一遍 `test/render/*` 全集（1151 项）：1133 pass / 11 fail**，这 11 项**与本批无关、改前就红**——为证明这点，
把 `public/assets/local/fx/index.json` 临时换回本批备份（B3 前）再跑同样 8 个文件：**同样 11 项、同样断言行**
（`t-render-baseline.log`），随后已换回（SHA256 `C08C31FD40E1515CAFABD240C2517ADC8255BA01E750A1521A87DE4D8DF7C615`）。
失败项：`board3d-extract`（缺 `mesh/trap_110/TX_trap_1105_accrate`）、`boardart`（`server/sim` 的 `bondStorm`
在 `render/fx.js FX_KINDS` 里没有视觉）、`feedback2-enemy-attack-clip` ×2、`impostor-bounds`、
`issue25-downback`、`prep-skins`、`skin-presentation` ×3、`vfx-reported031` —— 都是既有工作树里别的改动留下的，
不在本批范围，也没有被本批放大。

## ⑤ 真浏览器 2 套：`ofx.spawn` 键名对照 + 截图

`PORT=3191 node server/index.js` + `node handoff/fx-b3-skins16/check-skins.mjs --url http://127.0.0.1:3191`
（真 Chrome，`/dev/fx-viewer.html?panel=0`，与战斗同 `OfficialFx` + `FxWiring` + 战斗相机；`stopTicker()` 后手动步进：
18 帧起手 → `skillCmd('on')` 6 帧 → `skillCmd('attack')` 60 帧；包 `ofx.spawn` 逐帧记录键名，并用 `liveKeys(true)` 复核）。
视口 1600×900，截图按单位所在格裁 1040×640，未做任何画面修饰。`viewer.ready=true`、`error=null`、
`keys=5883`、**console/page error 0**。

| 皮肤 | skill | 默认 unit 的 `ofx.spawn` | 穿该皮肤后的 `ofx.spawn` | 粒子峰值（默认→皮肤） |
|---|---|---|---|---|
| `char_010_chen@nian#2`「岁红霞」 | S3 | `chen_skill_03_start`, `chen_skill_03_start_02`, `chen_skill_03_start_03`, `chen_skill_03_hit_01` | **`chen_skill_03_start_nian#2`, `chen_skill_03_start_02_nian#2`, `chen_skill_03_start_03_nian#2`, `chen_skill_03_hit_01_nian#2`**（4/4 全替换） | 50 → 99 |
| `char_1016_agoat2@epoque#34`「远行前的野餐」 | S3 | `agoat2_skill_03_buff_01`, `agoat2_skill_03_start_01`, `agoat2_skill_03_hit_01` | **`agoat2_skill_03_buff_01_epoque#34`, `agoat2_skill_03_start_01_epoque#34`, `agoat2_skill_03_hit_01_epoque#34`**（3/3 全替换） | 153 → 106 |

**“默认 vs 穿皮肤”走战斗形状的 info**（`render/app.js` 的 `unitKey(info)`：`spine` 仍是 charId、`skin` 是 skinId），
直接问 `wiring.unitKeyOf`：

```
char_010_chen      不穿：char_010_chen           穿 @nian#2：char_010_chen@nian#2       穿不存在的皮肤 @nosuch#99：char_010_chen（照旧退回）
char_1016_agoat2   不穿：char_1016_agoat2        穿 @epoque#34：char_1016_agoat2@epoque#34  穿不存在的皮肤：char_1016_agoat2（照旧退回）
```

**截图**（`handoff/shots/`）：

| 文件 | 内容 | SHA256 |
|---|---|---|
| `b3-chen-default-s3.png` | 陈 默认 S3：红色斩击 + 中心白闪 | `92CF975B095AEED28E6CA7C6E26200FC041B7C2CD14039BBDAE741FC76679B85` |
| `b3-chen-nian-s3.png` | 陈「岁红霞」S3 同一帧位：粉红龙 + 一圈白色星火 + 旋涡 | `BADDF13EEF8261BD866061E0BDFC8D008B398875C0896D75F30411395FF5D156` |
| `b3-agoat2-default-s3.png` | 娜仁图亚 默认 S3：白光 + 彩虹弧 + 青色光带 | `36A10E3E8550E3934FCC78F789B475BA1212CB0BC620876CC63738BA4A6C4157` |
| `b3-agoat2-epoque34-s3.png` | 「远行前的野餐」S3：绿野餐布 + 草莓 + 三叶草 + 绿旋涡 | `81394F8CA7BC6BC4E5D0FA2FC97BE966623F4FA2CB15A296C642EC2FF5C76393` |

原始记录（逐帧粒子曲线、每阶段键名、请求/错误日志）在 `handoff/fx-b3-skins16/browser-check.json`。
截图时取的是**粒子峰值帧**（`peakFrame + 1`，同一 seed、手动步进，可复现），不是随手一帧。

## ⑥ 跳过 / 改不了的键（含共享条目类问题）

### 6.1 跳过的 4 套（客户端确实没有密钥）

`char_002_amiya@epoque#4`、`char_002_amiya@winter#1`、`char_102_texas@epoque#7`、`char_102_texas@winter#1`：
`gap.json` `skinEffectKeys = 0`；皮肤战斗 prefab（`skinpack/char_002_amiya.ab char_002_amiya_epoque#4` 等）里
**没有** `CharacterSkinHooker` 组件，客户端 effects 索引里也没有任何 `_epoque#4` / `_winter#1` / `_epoque#7` 后缀键。
按指令跳过，**没有伪造任何键**。这 4 套在 `data/assets.json` 里本来就有头像/立绘/Spine（属美术管线，不属本批）。

### 6.2 `_fakeProjectileConfigs`（6 套）

`char_003_kalts@boc#6`、`@sale#14`、`char_1016_agoat2@epoque#34`、`@epoque#57`、`char_1020_reed2@epoque#30`、`@snow#8`
带官方“假弹道”：`{originProjectileKey, graphicProjectileKey, logicProjecitleKey, _fakeMuzzlePoint}`。

已做：把 5 个 `graphicProjectileKey`（`projectile_chr_kalts_graphic`、`projectile_chr_agoat2_graphic`、
`projectile_chr_agoat2_s1_graphic`、`projectile_chr_reed2_graphic`、`projectile_chr_reed2_s3_graphic`）**新建**进
`index.projectiles`（用与 `crawl_units` 同一套逻辑爬 `battle/prefabs/[uc]projectiles.ab`，并用 B0 已登记的
`projectile_chr_makoto_s1_graphic` 做过自测：**除 B0 按表改过的 3 个字段外 0 差异**），其 `main` / `effects` /
behaviours 字段按同表再替换（如 `kalts_attack_01_trail` → `kalts_attack_01_trail_boc#6`）；unit 的 `projectiles`
列表换成 graphic 弹。

**没做（与 B0 同边界，如实列出）**：

1. 攻击自己的 `projectileKey` 仍是共享的 origin 条目（`projectile_chr_kalts` 等），而**共享条目不能改**：
   它同时被默认皮肤和其它干员使用，原地改键会把默认皮肤一起改掉。所以这 6 套在**飞行拖尾**上仍播默认皮肤的
   `kalts_attack_01_trail` / `agoat2_attack_trail_01` / `reed2_attack_trail`。
2. 更关键：official 运行时是「graphic 弹负责外观 + logic 弹负责命中」两条同时存在，而 index 的 attack 只有**一个**
   `projectileKey`。把 `projectileKey` 改指 graphic 会丢掉 origin 的 `onHit` 行（`kalts_attack_01_hit` /
   `agoat2_attack_hit_01` / `reed2_attack_hit` —— graphic 条目里没有这些行，实测：`projectile_chr_kalts_graphic.effects
   = [kalts_attack_01_trail_boc#6]`，`projectile_chr_kalts.effects = [kalts_attack_01_hit, kalts_attack_01_trail]`）。
   要同时保住两者，得给渲染层加“一条 attack 播两个弹道”的能力，不在数据批范围。
3. `logicProjecitleKey`（客户端原拼写如此）是纯逻辑弹，无外观，未登记。
4. `_fakeMuzzlePoint`（kalts 5 / agoat2 5 与 12 / reed2 9 与 11）未表达：index 没有“炮口选择”字段，渲染层自己挑挂点
   （与 B0 ⑥.2 同）。

### 6.3 官方表里「默认 unit 根本没命名」的 fromEffect（无从替换）

皮肤表并非每条都能落到默认 unit 的某个键上——默认 unit 没写这些键，就没有可替换的对象。皮肤侧的**目标键**都真实存在、
也都已登记，只是本索引里没有可替换的源头（`merge-skins.py` 逐条统计，`toNotInClient` 全 0）：

| skin | 表对数 | 默认 unit 未命名（去重） | unit 实际键 | 客户端该皮肤键 | 未命名的 fromEffect |
|---|---|---|---|---|---|
| `char_003_kalts@boc#6` | 10 | 1 | 10 | 35 | `common_char_birth_01` |
| `char_003_kalts@sale#14` | 10 | 1 | 10 | 37 | `common_char_birth_01` |
| `char_010_chen@nian#2` | 20 | 0 | 21 | 20 | — |
| `char_010_chen@sale#10` | 21 | 1 | 21 | 22 | `common_char_birth_01` |
| `char_017_huang@as#1` | 19 | 0 | 21 | 19 | — |
| `char_017_huang@witch#5` | 23 | 3 | 21 | 24 | `common_char_birth_01`, `huang_skill_03_buff_02_2`, `huang_skill_03_buff_02_3` |
| `char_1012_skadi2@boc#4` | 20 | 6 | 14 | 24 | `common_char_birth_01`, `extra_skadi2_buff_01`, `extra_skadi2_skill_01_begin_start_01`, `extra_skadi2_skill_02_begin_start_02`, `extra_skadi2_skill_03_begin_start_01`, `extra_skadi2_skill_03_buff_weapon_01` |
| `char_1012_skadi2@iteration#2` | 14 | 0 | 14 | 24 | — |
| `char_1013_chen2@boc#6` | 36 | 10 | 25 | 35 | `chen2_skill_01_buff_01_B`, `chen2_skill_01_buff_02_B`, `chen2_skill_01_start_01_B`, `chen2_skill_02_buff_02_B`, `chen2_skill_02_start_01_B`, `chen2_skill_03_buff_01_B`, `chen2_skill_03_buff_02_B`, `chen2_skill_03_buff_03_B`, `chen2_skill_03_start_01_B`, `chen2_skill_03_start_02_B` |
| `char_1013_chen2@summer#20` | 36 | 11 | 25 | 41 | 同上 10 条 + `common_char_birth_01` |
| `char_1014_nearl2@epoque#17` | 25 | 4 | 18 | 24 | `nearl2_skill_03_buff`, `nearl2_skill_03_buff_02_b`, `nearl2_skill_03_buff_03_a`, `nearl2_skill_03_buff_03_b` |
| `char_1016_agoat2@epoque#34` | 28 | 5 | 18 | 24 | `agoat2_skill_03_weapon_01` … `_05` |
| `char_1016_agoat2@epoque#57` | 28 | 5 | 18 | 27 | `agoat2_skill_03_weapon_01` … `_05` |
| `char_1019_siege2@epoque#50` | 18 | 2 | 15 | 22 | `common_char_birth_01`, `siege2_attack_start_02_back` |
| `char_1020_reed2@epoque#30` | 24 | 4 | 20 | 22 | `common_char_birth_01`, `reed2_birth_01_start`, `reed2_skill_01_buff`, `reed2_skill_03_buff_back_04` |
| `char_1020_reed2@snow#8` | 23 | 2 | 20 | 24 | `common_char_birth_01`, `reed2_skill_03_buff_back_04` |

两点说明：

1. `common_char_birth_01` 是**通用出生特效**，由共享代码路径播（不在 unit prefab 的 `startEffect` 里；本批 11 名干员的
   `startEffect` 全是 `null` 或自己的 `skadi2_birth_01_start` / `agoat2_birth_01`）。B0 遇到的是它的 delay 变体
   `common_char_birth_01_delay_02`，按“同一张表”把 startEffect 直接换成了皮肤出生键；本批没有这种变体，**不猜**。
2. `chen2` 的 10 个 `_B` 形态键：客户端**同时**存在 `chen2_skill_0X_..._b` 与 `..._b_<skin>`，但我们的默认 unit
   只命名了不带 `_b` 的那一套（默认 unit 的 `refs` 25 条里没有 `_b`），所以表里的 `_B` 条目无从落地。皮肤侧的
   `..._B_boc#6` 已登记，任何按名解析都能拿到。

### 6.4 皮肤的美术 / Spine / 语音

按指令只做特效。这 20 套在 `data/assets.json` 的 `chars[].skins` 里**都已存在**（头像 20/20、立绘 20/20、
Spine 10/20），`inject-skins-assets`（281 套）与 `inject-skin-voices`（840 URL）本轮没有新增皮肤记录；
本批没有为它们补头像/立绘/Spine 文件（既有资产或缺失都在美术管线里，不在本批范围）。

### 6.5 没有做的验证

没有启动真局内对局（`RENDER_E2E`）——证据是同一套 `OfficialFx` + `FxWiring` 的 `/dev/fx-viewer.html`（与战斗同相机、
同 wiring、同 `unitKeyOf`）加上战斗形状 info 的复现，与 B0/B1/B2 一致。

## 回滚

三份清单与 assets 的改前备份在仓库外：`E:\Workbox\_unpack\b3\backup\`
（`fx-index.json` SHA256 `D552EC3E07FED3FBFE95C3A0C342467807A7B5ED8AECAFC41DF0EEB417DFAE29`、`fx-textures.json`、
`local-fx.json`、`public-local-fx.json`、`assets.json`、`public-assets.json`）。回滚 = 把它们拷回
`public/assets/local/fx/{index,textures}.json`、`data/local-fx.json`、`data/assets.json`，删掉本轮新增的
`public/assets/local/fx/{prefabs,tex,mesh}` 新文件（清单已无引用），再 `node tools/sync-static-web.mjs`。

## 复现命令单

```
python handoff/fx-b3-skins16/merge-skins.py --batch 0 [--write]      # 只增合并（无 --write 为 dry run）
python tools/local-extract/extract.py --only fx --game "<AB/Windows>" --out public/assets/local \
  --fx-keys "<handoff 里的 428 keys>" --fx-add-only
node tools/fetch-assets.mjs --offline --add-only
node tools/inject-skins-assets.mjs
node tools/inject-skin-voices.mjs
node tools/sync-static-web.mjs
node handoff/fx-b3-skins16/verify-skins.mjs                          # 0 悬空
node tools/assets/coverage.mjs --fx --files                          # fileErrors 0
node handoff/fx-b3-skins16/check-skins.mjs --url http://127.0.0.1:3191  # 浏览器 + 截图
```
