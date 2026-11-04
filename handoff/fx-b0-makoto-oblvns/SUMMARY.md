# B0 — 结城理 `char_4217_makoto` / 丰川祥子 `char_4182_oblvns` 官方特效接入（2026-11-01）

客户端 `E:\Hypergryph Launcher\games\Arknights`（`Arknights_Data\StreamingAssets\AB\Windows`，`26-10-20-11-10-38-04170990`）。
两份 effect bundle：`battle/prefabs/effects/makoto.ab`（90 prefab / 48 `_p3r#1`）、`battle/prefabs/effects/oblvns.ab`（63 / 32 `_avemujica#1`）。
皮肤：`char_4217_makoto@p3r#1`「见证荣光」（`2026#p3r`，女神异闻录３ Reload）、`char_4182_oblvns@avemujica#1`「旋律的主人」（`2025#avemujica`，Ave Mujica）。

**皮肤半边用的是客户端自己的映射表**，不是命名猜测：皮肤战斗 prefab（`skinpack/<charId>.ab` 里的
`<charId>_p3r#1` / `_avemujica#1`，挂点 prefab）根上的 `CharacterSkinHooker._replaceEffectPairs` 是官方
`{fromEffect, toEffect}` 表（结城理 43 对、丰川祥子 32 对），`_useFakeProjectile` / `_fakeProjectileConfigs`
是它的“假弹道”（图形弹）配置。挂点则从那同一个 prefab 的 `FaceSwitcher/…` 实读（`fx.skin_points`）。

## ① 解出与登记的数量

| 项目 | 旧 → 新 | 增量 |
|---|---|---|
| `fx/index.json` `prefabs` | 4658 → **4812** | **+154** |
| `fx/textures.json` `textures` | 3560 → **3678** | **+118** |
| `data/local-fx.json` `fx/mesh` | 1257 → **1302** | **+45** |
| `data/local-fx.json` 条目总数 | 9491 → **9808** | +317（prefab 4672→4826 / tex 3560→3678 / mesh 1257→1302） |
| 磁盘 `public/assets/local/fx/` | — | 215.6 MB（prefab 154 / tex 295 引用（118 新）/ mesh 87 引用（45 新）） |

154 个 key = 两个 bundle 的全部 **153** 个 prefab + 结城理默认 `startEffect` 命名的 `common_char_birth_01_delay_02`
（另一 bundle 的通用键，此前未登记）。导出命令为既有入口，只增不删：

```
python tools/local-extract/extract.py --only fx --fx-keys "<154 keys>" --fx-add-only
→ fx: 154 prefabs, 295 textures, 87 meshes …; done: 832 files extracted
```

顺序照上一单：`extract.py --only fx` → `fetch-assets --offline --add-only` → `inject-skins-assets`（281 套皮肤）→
`inject-skin-voices`（4 语言树 / 840 URL）→ `sync-static-web`。`data/assets.json` 与 `public/data/assets.json`、
`data/local-fx.json` 与 `public/data/local-fx.json` 运行后字节相同。

## ② `units` / `skins` 新增条目与键映射

`fx/index.json` 只增不删（脚本逐 key 比对：旧条目 0 覆盖、0 删除；遇同 key 不同内容直接拒绝写入）：

| 表 | 旧 → 新 | 新增 key |
|---|---|---|
| `units` | 520 → **524** | `char_4217_makoto`、`char_4182_oblvns`、`char_4217_makoto@p3r#1`、`char_4182_oblvns@avemujica#1` |
| `skins` | 514 → **518** | 同上 4 条（默认皮肤 `chararts` defaultskin 挂点 + 皮肤 `skinpack` 挂点） |
| `skills` | 602 → **608** | `skchr_makoto_1/2/3`、`skchr_oblvns_1/2/3` |
| `projectiles` | 544 → **562** | `projectile_chr_makoto_s1_graphic` + 丰川祥子 17 个 `projectile_chr_oblvns*` |

**默认 unit（挂点 + skills 键映射）**

- `units['char_4217_makoto']`：prefab `charpack/char_4217_makoto.ab`，6 modes（`Default` / `Stand_S1` / `Stand_S2` /
  `Stand_S3_1` / `Stand_S3_2` / `Switch2Normal`），skills `skchr_makoto_1..3`，1 projectile，31 refs，
  `startEffect = common_char_birth_01_delay_02`；挂点 `HitPoint / Muzzle / OriginMuzzle`（来源 `chararts/char_4217_makoto.ab defaultskin`）。
- `units['char_4182_oblvns']`：prefab `charpack/char_4182_oblvns.ab`，6 modes（`Default` / `S2_AttackSpeed` / `S2_Atk` /
  `S2_Fever` / `S3` / `S2_Fever_Mag`），skills `skchr_oblvns_1..3`，8 projectiles，30 refs；
  挂点 `HitPoint / Muzzle / Muzzle_Talent / OriginMuzzle`。

**皮肤 unit = 默认 unit 深拷贝 + 官方 `_replaceEffectPairs` 表逐键替换**（modes / skills / talents / abilities /
spineEffects / refs 全部替换，`prefab` 指向 `skinpack/<charId>.ab`，`skin`=skinId，`skinOf`=charId，`source`=`skinpack/… <prefab>`）

- `char_4217_makoto@p3r#1`：43 对表里 **31 对**被默认 unit 实际命中；`common_char_birth_01_delay_02 → makoto_birth_01_p3r#1`、
  `makoto_skill_03_p1_buff_01_L/R → *_p3r#1`（客户端 prefab 是小写 `_l/_r`，按索引既有小写约定落键）也照表替换。
  挂点 4 个（`HitPoint / Muzzle / OriginMuzzle` front+back、`HeadPoint`），来自 `skinpack/char_4217_makoto.ab char_4217_makoto_p3r#1`。
  假弹道：`projectile_chr_makoto_s1 → projectile_chr_makoto_s1_graphic`（官方 `_fakeProjectileConfigs`），
  该图形弹的 `main` 按同表改成 `makoto_skill_01_trail_01_p3r#1`。
- `char_4182_oblvns@avemujica#1`：32 对表里 **30 对**命中；含官方**互换**两对
  `oblvns_skill_02_start_A → oblvns_skill_02_start_b_avemujica#1`、`oblvns_skill_02_start_B → oblvns_skill_02_start_a_avemujica#1`
  （若按“加后缀”猜会猜错）。挂点 5 个（多一个 `Muzzle_Talent`），来自 `skinpack/char_4182_oblvns.ab char_4182_oblvns_avemujica#1`。

**0 悬空的证据**（`verify.txt`，逐 unit → modes/skills/talents/abilities → prefab 描述文件 → textures/mesh → 磁盘）：

```
char_4217_makoto [charpack/char_4217_makoto.ab] 6 modes, 3 skills, 2 projectiles, 32 effect keys → 32 prefabs / 413 texture refs / 90 mesh refs, 3 mount points — all resolve
char_4182_oblvns [charpack/char_4182_oblvns.ab] 6 modes, 3 skills, 16 projectiles, 30 effect keys → 30 prefabs / 325 texture refs / 92 mesh refs, 4 mount points — all resolve
char_4217_makoto@p3r#1 [skinpack/char_4217_makoto.ab] 6 modes, 3 skills, 1 projectiles, 36 effect keys → 36 prefabs / 522 texture refs / 115 mesh refs, 4 mount points — all resolve
char_4182_oblvns@avemujica#1 [skinpack/char_4182_oblvns.ab] 6 modes, 3 skills, 16 projectiles, 52 effect keys → 52 prefabs / 633 texture refs / 164 mesh refs, 5 mount points — all resolve
all fx references of the four entries resolve to files on disk
```

两个皮肤 unit 的**单元级**效果键与默认 unit 的交集为 **0**（31/31、30/30 全部替换）；官方表里 `toEffect` 在客户端
**100% 存在**（大小写归一后 `toNotInClient = []`）。

### 皮肤特效在实战链路上真的会生效（上一单那 4 行不够）

按 `render/app.js` 真实的 `unitKey(info) = [diy charId, info.spine, chess charId, defId]` 形状复现（穿皮肤时
`info.spine` 仍是 charId），在 `/dev/fx-viewer.html` 里新建同形状 `FxWiring` 实测：

| 穿皮肤 | 上一单那 4 行（`cands.push(worn)`） | 现在 |
|---|---|---|
| `char_4217_makoto` + `@p3r#1` | `char_4217_makoto`（皮肤永远轮不到） | `char_4217_makoto@p3r#1` |
| `char_4182_oblvns` + `@avemujica#1` | `char_4182_oblvns` | `char_4182_oblvns@avemujica#1` |
| 无索引条目的皮肤 `@sale#14` | `char_4217_makoto` | `char_4217_makoto`（照旧退回） |

因此改了 `public/js/render/vfx/wiring.js` 的一处顺序（5 行）：皮肤键插在“显式覆盖”（插件 unit、`rec.fx.unit`）之后、
`info.spine` / `defId` 兜底之前 —— `cands.push(worn)` → `cands.splice(heads, 0, worn)`，并加了 `heads` 计数。
渲染层改动，无玩法/数据/golden 影响（`test/render/*` 85 项 + `test/assets.test.js` 57 项 + `npm run typecheck` 全绿，见 §④）。

## ③ `ofx.spawn` 实测键名（真浏览器）

`PORT=3171 node server/index.js` + `http://127.0.0.1:3171/dev/fx-viewer.html?panel=0`，
`window.__fx.stopTicker()` 后手动步进（`skillDemo(unit,{s,manual:true})` → `skillCmd('on')` → 18 帧 → `skillCmd('attack')` → 60 帧），
包 `ofx.spawn` 记录键名，并用 `liveKeys(true)` 复核“正在播”。

| 单位 | skill | 实测 `ofx.spawn` 键（= `liveKeys`） | 粒子峰值 |
|---|---|---|---|
| `char_4217_makoto` | S1/S2/S3 | `makoto_attack_a_start_01`, `makoto_attack_a_hit_01` | 28 |
| `char_4217_makoto@p3r#1` | S1/S2/S3 | **`makoto_attack_a_start_01_p3r#1`**, **`makoto_attack_a_hit_01_p3r#1`** | 53 |
| `char_4182_oblvns` | S1 | `oblvns_skill_01_start`, `oblvns_attack_01_start`, `oblvns_attack_01_trail`, `oblvns_attack_01_hit` | 51 |
| | S2 | `oblvns_skill_02_buff`, `oblvns_skill_02_start_b`, `oblvns_skill_02_trail`, `oblvns_skill_02_hit` | 69 |
| | S3 | `oblvns_skill_03_buff`, `oblvns_skill_03_range`, `oblvns_skill_03_start`, `oblvns_skill_03_trail_02`, `oblvns_skill_03_hit_02` | 135 |
| `char_4182_oblvns@avemujica#1` | S1 | **`oblvns_skill_01_start_avemujica#1`**, **`oblvns_attack_01_start_avemujica#1`**, `oblvns_attack_01_trail`, `oblvns_attack_01_hit` | 44 |
| | S2 | **`oblvns_skill_02_buff_avemujica#1`**, **`oblvns_skill_02_start_a_avemujica#1`**, **`oblvns_skill_02_start_a_02_avemujica#1`**, `_trail`, `_hit` | 96 |
| | S3 | **`oblvns_skill_03_buff_avemujica#1`**, **`oblvns_skill_03_range_avemujica#1`**, **`oblvns_skill_03_start_avemujica#1`**, `oblvns_skill_03_trail_02`, `oblvns_skill_03_hit_02` | 368 |

（粗体的都是本轮新增的官方皮肤键；`oblvns_skill_02_start_a_02_avemujica#1` 系那对官方互换键的直接证据——
默认 S2 播 `start_b`，穿 skin 播 `start_a_avemujica#1`。）

**“默认 vs 穿皮肤”对照走真实 battle 形状的 info**（`spine` = charId、`skin` = skinId，靠 §②修好的顺序）：

```
char_4217_makoto: unitKeyChosen=char_4217_makoto@p3r#1  keys=[makoto_attack_a_start_01_p3r#1, makoto_attack_a_hit_01_p3r#1]
char_4182_oblvns: unitKeyChosen=char_4182_oblvns@avemujica#1  keys=[oblvns_skill_03_buff_avemujica#1,
  oblvns_skill_03_range_avemujica#1, oblvns_skill_03_start_avemujica#1, oblvns_skill_03_trail_02, oblvns_skill_03_hit_02]
```

**截图**（2374×1204 视口截屏，按单位/假人所在格裁成 1040×660，未做任何画面修饰；`handoff/shots/`）：

| 文件 | 内容 | SHA256 |
|---|---|---|
| `b0-makoto-default-s3.png` | 结城理默认 S3 攻击命中（金色环 + 碎片） | `639E776E1DE845E4CA2D2BCBA3D2DF7C5088231C9B8F1FBBC93A65A496D7DA0C` |
| `b0-makoto-p3r-s3.png` | 结城理「见证荣光」同一帧位（蓝白星爆） | `E11F455121F6D6D3C83F203688E2F6F92B73776F2FF72A3D90BD31F5D833C970` |
| `b0-oblvns-default-s3.png` | 丰川祥子默认 S3（红色法阵 + 光墙） | `690DE04EC205F261EE1CC88BCB69CF28C726B89AD316D6150020470101F8A94A` |
| `b0-oblvns-avemujica-s3.png` | 「旋律的主人」S3（蓝橙条纹光墙 + 崩坏星） | `A58263C35FD035D6CDD747F000D9005CA448F89A69BF86D0796235F8AA8A81C1` |

## ④ coverage 与测试（原文）

`node tools/assets/coverage.mjs --fx --files` → **fileErrors 0**（stderr 无 `missing FX file` 行），退出码仍是 1，来自既有的 roster 缺口：

```
改前：第二期下半 1267 records, 44 with missing assets / 第二期上半 941, 0 / 第一期下半 785, 63 / 第一期上半 771, 63
改后：第二期下半 1267 records, 38 with missing assets / 第二期上半 941, 0 / 第一期下半 785, 63 / 第一期上半 771, 63
```

-6 正好是本批：`operator char_4217_makoto`、`operator char_4182_oblvns` + 4 条棋格
（`chess_zj_60_5_a/b` 结城理、`chess_zj_oblvns_a/b` 丰川祥子）。剩余 38/63/63 与本批无关（`char_4231_clemnt`、
`char_4220_kormr` 等旧产物缺口），未动。

```
node --test test/render/vfx-index2.test.js test/render/vfx-skillfx.test.js test/render/vfx-effect.test.js
ℹ tests 69  ℹ pass 69  ℹ fail 0
（wiring.js 改动后加跑 test/render/plugin-fx.test.js：ℹ tests 85  ℹ pass 85  ℹ fail 0）

node --test test/assets.test.js
ℹ tests 57  ℹ pass 57  ℹ fail 0

node --test test/data.test.js
ℹ tests 37  ℹ pass 37  ℹ fail 0

npm run typecheck
> tsc --noEmit --checkJs -p jsconfig.json      （无输出，exit 0）
```

`node tools/sync-static-web.mjs` → `Sync complete: public/ is now fully self-contained!`

## ⑤ 缺哪些美术 / spine（留给后续单人，本批只做特效）

两套皮肤在 `data/assets.json`、`data/skins-installed.json`、`public/data/*` 里**都不存在**（`inject-skins-assets`
只覆盖了既有的 281 套）。要补的是（路径按仓库既有 `#`→`_` 约定）：

| 资产 | `char_4217_makoto@p3r#1` | `char_4182_oblvns@avemujica#1` |
|---|---|---|
| 皮肤头像 | `/assets/char/skin_avatar/char_4217_makoto_p3r_1.png` | `/assets/char/skin_avatar/char_4182_oblvns_avemujica_1.png` |
| 半身像 | `/assets/char/portrait/char_4217_makoto_p3r_1.png` | `/assets/char/portrait/char_4182_oblvns_avemujica_1.png` |
| 立绘 | `/assets/char/illust/skin/char_4217_makoto_p3r_1.(png\|webp)` | `/assets/char/illust/skin/char_4182_oblvns_avemujica_1.(png\|webp)` |
| Spine 正面+背面 | `/assets/spine/op/char_4217_makoto/char_4217_makoto_p3r_1/{front,back}/*.{skel,atlas,png}`（+ `pma`/`anims`/`animations`/`events`/`hits`/`bounds`） | `/assets/spine/op/char_4182_oblvns/char_4182_oblvns_avemujica_1/{front,back}/…` |
| `assets.json` 条目 | `chars['char_4217_makoto'].skins['char_4217_makoto@p3r#1'] = {name:「见证荣光」, group:「女神异闻录３ Reload」, avatar, portrait, illust, spine}` | 同理，`name:「旋律的主人」, group:「Ave Mujica」` |
| 皮肤语音 | `inject-skin-voices` 的 840 条 URL 未含这两套 | 同 |

数据源都在客户端：`skinpack/char_4217_makoto.ab` / `skinpack/char_4182_oblvns.ab` 里有战斗与大厅两套
`char_…_p3r#1(.skel/.atlas/Texture2D)`、`char_…_p3r#1b`、`illust_char_…_p3r#1(1b)` 立绘 prefab 与 `build_char_…`；
头像/半身像按仓库 `fetch-skin-avatars` / `fetch-skin-portraits` 的既有来源取（本次未跑网络任务）。

## ⑥ 被跳过的键与原因

1. **丰川祥子 20 个弹道内部效果键仍是默认皮肤**（`verify` 里可复现）：`oblvns_attack_01_hit/trail`、
   `oblvns_skill_01_hit/trail(_02…_08)`、`oblvns_skill_02_hit(_02)/trail(_02)`、`oblvns_skill_03_hit(_02)/trail(_02)`、
   `oblvns_talent_trail`。原因：这些键写在 **`index.projectiles` 的共享弹道条目**里（`[uc]projectiles.ab` 的
   `projectile_chr_oblvns*`），客户端**没有**带 `_avemujica#1` 的弹道 prefab；在共享条目上原地改键会连默认皮肤一起改掉。
   官方是靠运行时对“按名生成效果”套 `_replaceEffectPairs`；要补这一层得给渲染层加“按皮肤换键”，不在本批范围。
   （结城理没有这个问题：客户端给了 `projectile_chr_makoto_s1_graphic`，假弹道已按官方配置接上，其 `main` 也换成了 p3r 拖尾。）
2. **`_fakeMuzzlePoint: 5`**（假弹道用第 5 个炮口）未表达：索引里没有“炮口选择”字段，渲染层自己挑挂点。
3. 结城理 12 对 / 丰川祥子 2 对官方表条目，其 `fromEffect` 默认 unit 根本没命名（例如
   `makoto_skill_03_p1_weak_01`、`makoto_talent_start_01`、`oblvns_skill_02_start_a_02`），无从替换；这些 prefab
   本身已全部导出并登记，任何按名取用的路径都能解析。
4. 皮肤的美术 / spine / 语音半边按指令不做（见 §⑤）。
5. 未做的事故说明：没有启动真局内对局（`RENDER_E2E`）截图，证据是同一套 `FxWiring` + `OfficialFx` 的
   `/dev/fx-viewer.html`（与战斗同相机、同 wiring）以及 `unitKeyOf` 的 battle 形状复现。

## 回滚

三份清单的改前备份在仓库外：`E:\Workbox\_unpack\b0\backup\{fx-index,fx-textures,local-fx,public-local-fx}.json`
（`fx-index.json` sha256 前 16 位 `4f0c2b9e3776ac0a`，6861598 B）。回滚 = 把 `fx-index.json`/`fx-textures.json`
拷回 `public/assets/local/fx/`、`local-fx.json` 拷回 `data/`，删掉本轮新增的
`public/assets/local/fx/{prefabs,tex,mesh}` 新文件（清单里已无引用），再 `node tools/sync-static-web.mjs`；
`public/js/render/vfx/wiring.js` 用 `git checkout --` 还原那 5 行。
