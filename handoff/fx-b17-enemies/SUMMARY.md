# B17 — 6 个敌人的官方战斗特效接入（enemy 类，特效主线最后一批）

仓库 `E:\Workbox\系统`，客户端 `E:\Hypergryph Launcher\games\Arknights\Arknights_Data\StreamingAssets\AB\Windows`
（LZ4AK，`26-10-20-11-10-38-04170990`）。缺口来源 `E:\Workbox\_unpack\fx-gap\gap.json`（`generatedAt` 2026-11-01T09:42:42Z，
其 `sources.client` 记的是 `26-08-16`，但本批实际读的是上面这台 26-10-20 客户端）。

**重枚举结论**：`gap.json` 里**没有** `batches.enemy` 这个键（`batches` 只有 `named` / `operators` / `skins`）；
enemy 类在 `gaps[]` 数组里按 `category === "enemy"` 过滤，恰好 **6 条**，与 `totals.gaps.byCategory.enemy = 6`、
`totals.gaps.solvableByCategory.enemy = {solvable: 6, unsolvable: 0}` 一致。6 条的 `id` / `client.enemyPrefab` 与任务给的
`enm_pfb_9 / 11 / 15` 提示完全吻合（见 §①）。本批 **0 跳过、0 冲突拒绝以外的损失**。

---

## ① 6 个敌人名单（id + 名字 + 键数）

| # | id | 名字 | 敌人 prefab bundle | effect 键数 | modes | skills | talents | 弹道 |
|---|---|---|---|---|---|---|---|---|
| 1 | `enemy_1201_sfzhi` | 墨浪 | `battle/enm_pfb_9.ab` | **3** | 1（Default） | 0 | 0 | 1 |
| 2 | `enemy_1249_lysdb` | 莱茵生命防卫科成员 | `battle/enm_pfb_11.ab` | **3** | 1（Default） | 0 | **1**（Shield） | 0 |
| 3 | `enemy_1254_lypa` | 实验用动力装甲 | `battle/enm_pfb_11.ab` | **2** | 1（Normal） | 0 | 0 | 0 |
| 4 | `enemy_1275_dwlock` | 萨卡兹王庭军术师 | `battle/enm_pfb_11.ab` | **7** | 1（Default） | **1**（deatheye） | 0 | 3 |
| 5 | `enemy_1373_ltnhor_2` | 巫王乐团圆号手 | `battle/enm_pfb_15.ab` | **8** | **2**（Default / Enthu） | **2**（attacktwotarget / …_enthu） | **1**（switchMode） | 2 |
| 6 | `enemy_1376_ltndru` | 残党乐团鼓手 | `battle/enm_pfb_15.ab` | **7** | **2**（Default / Enthu） | **2**（aoeattack / …_enthu） | **1**（switchMode） | 1 |
| | **合计** | | **3 bundle** | **30 条 refs → 28 个不同键** | | **5 skill 条目** | **3 talent** | **7 弹道** |

28 个键的并集（`crawl.json` 的 `referenced`，客户端 0 缺失）：

```
common_radical_01  common_radical_02
enemy_sfzhi_attack_hit_01  enemy_sfzhi_die_01  enemy_sfzhi_trail_01
enemy_lysdb_attack_buff  enemy_lysdb_attack_hit  enemy_lysdb_attack_start
enemy_lypa_attack_hit  enemy_lypa_attack_start
enemy_dwlock_attack_hit_01  enemy_dwlock_attack_start_01  enemy_dwlock_attack_trail_01
enemy_dwlock_skill_hit_01  enemy_dwlock_skill_hit_02  enemy_dwlock_skill_line_01  enemy_dwlock_skill_start_01
enemy_ltnhor_attack_start_01  enemy_ltnhor_attack_trail_01  enemy_ltnhor_attact_hit_01
enemy_ltnhor_attack_ap_start_01  enemy_ltnhor_attack_ap_trail_01  enemy_ltnhor_attact_ap_hit_01
enemy_ltndru_attack_ap_start_01  enemy_ltndru_attack_ap_start_02  enemy_ltndru_attack_ap_start_03
enemy_ltndru_attack_ap_trail_01  enemy_ltndru_attact_ap_hit_01
```

（`enemy_ltnhor_attact_hit_01` / `enemy_ltnhor_attact_ap_hit_01` / `enemy_ltndru_attact_ap_hit_01` 里的
`attact` 是**客户端 prefab 里的真实拼写**，不是本批的笔误；照抄不改。）

---

## ② 定位方式：敌人特效的 bundle 与挂点从哪来

干员走 `charpack/<charId>.ab`（逻辑）+ `chararts/<charId>.ab`（挂点），**敌人不是这条路**。本批的定位链条是：

1. **缺口 → 敌人 id → 敌人自己的 prefab**：`gap.json` 的 enemy 条目已经带 `client.enemyPrefab`。客户端核对方式与仓库既有
   一致：`tools/local-extract/fx.py` 的 `ENEMY_GLOB = 'battle/enm_pfb_*.ab'` 建**容器索引**（`container_index()`，
   按 bundle 的 size+mtime 缓存到 `.cache/fx/enemies.json`），拿到 `敌人 id → battle/enm_pfb_*.ab`。
   本次实读：`container index: 38 bundles read in 8.2s` → **2206 个敌人 prefab**，6 个 id 全部命中（3 个 bundle）。
2. **敌人 prefab 里同时有「模型挂点」和「特效发射器」**：`parse_unit(kind='enemy')` 直接在这一个 prefab 上取
   - `modes[]`：`attack`（`RangedAttack` / `cbt`）、`combat`（`MeleeAttack` / `AbilityRandomGroup`）→ `UberEffectEmitter`
     的 `_castEffects` / `_hitEffects` / `_startEffects`…（`emit_row()` 归一化成 `cast` / `hit` 行）；
   - `deadEffect` / `startEffect`（`_deadEffect` / `_startEffect`）；
   - 技能节点：类名以 `…EnemySkill` 结尾的节点（`ENEMY_SKILL_CLASS`）→ `unit.skills[<节点名小写>]`；
   - 天赋/模式切换节点：`Talent` + `PassiveBuffAbility`（`enemy_talent_prefixes()` 用 `data/enemies.json` 的
     `talents.bb` / `bbStr` 定位）→ `unit.talents`；
   - **挂点**：prefab 的 `Graphic/FaceSwitcher/Spine/{HitPoint,HeadPoint,MuzzlePoint,…}`（`skin_points()`），写进
     `index.skins[<敌人 id>]`，`source: "battle/enm_pfb_9.ab enemy_1201_sfzhi"`——形状与既有 249 个 enemy 条目一字不差。
3. **effect prefab 本体在 `pkgrps/` 的打包里，不在 `battle/prefabs/effects/`**：这是敌人/召唤物/地图特效的公共约定
   （`EFFECT_GLOBS = ('battle/prefabs/effects/*.ab', 'pkgrps/btl_pfb_fx_*.ab')`）。本批 28 个键的实际归属：

   | 敌人 prefab | 特效所在 bundle |
   |---|---|
   | `battle/enm_pfb_9.ab`（sfzhi） | `pkgrps/btl_pfb_fx_enemy_10.ab` |
   | `battle/enm_pfb_11.ab`（dwlock） | `pkgrps/btl_pfb_fx_enemy_4.ab` |
   | `battle/enm_pfb_11.ab`（lysdb / lypa） | `pkgrps/btl_pfb_fx_enemy_7.ab` |
   | `battle/enm_pfb_15.ab`（ltnhor_2 / ltndru） | `pkgrps/btl_pfb_fx_enemy_7.ab` |
   | `common_radical_01/02`（两支乐团的共用件） | `battle/prefabs/effects/common.ab` |

   即：**敌人 prefab 的编号与 effect bundle 的编号不对应**（`enm_pfb_11` 的两个术师在 `_4.ab`，两个近战在 `_7.ab`），
   所以只能靠 `EFFECT_GLOBS` 的容器索引按键查，不能按名字猜。
4. **Ltndru / Ltndor 的 `*_ap_*` 键属于 Enthu 形态**：`_ap_` 前缀的 start/trail/hit 挂在 `modes[Enthu].attack` 上，
   由天赋 `switchMode`（buff `enemy_act29side[siwtch_mode_enthu]`）切换进去；Default 形态用的是不带 `_ap_` 的那套。
   浏览器验证里用 `skillCmd('form','Enthu')` 复现了这个切换（见 §⑤）。

**结论：敌人特效的定位 = `battle/enm_pfb_*.ab` 容器索引 → 单个 prefab 上的 emitter/技能/天赋节点 → 键名 →
`pkgrps/btl_pfb_fx_enemy_*.ab` 与 `battle/prefabs/effects/common.ab` 两个 effect 容器。没有 `chararts`/`skinpack` 对应物。**

---

## ③ 增量（只增不删；prefab / tex / mesh / index 各 +多少）

导出命令（`--fx-add-only` = 同 key 不动）：

```
python tools/local-extract/extract.py --only fx --fx-keys "<28 keys>" --fx-add-only
→ fx: 16 prefabs, 30 textures, 4 meshes, 785 units, 849 projectiles, 665 skills
→ done: 83 files extracted, manifest data/local-assets.json (1676 entries)
```

| 项目 | 改前 | 改后 | 增量 |
|---|---|---|---|
| `fx/index.json` `prefabs` | 10307 | **10323** | **+16** |
| `data/local-fx.json` `fx/prefabs` | 10321 | **10337** | **+16** |
| `data/local-fx.json` `fx/tex` | 6853 | **6857** | **+4** |
| `data/local-fx.json` `fx/mesh` | 2298 | **2298** | **0**（4 个 mesh 文件按同内容重写，条目未变） |
| `data/local-fx.json` `count` | 19474 | **19494** | **+20**（= 16 prefab + 4 tex） |
| `fx/index.json` `units` | 785 | **791** | **+6** |
| `fx/index.json` `skins` | 779 | **785** | **+6**（6 个敌人的挂点表） |
| `fx/index.json` `projectiles` | 849 | **853** | **+4** |
| `fx/index.json` `skills` | 665 | **665** | **0**（敌人的技能节点按设计不进 `index.skills`：键名 `attacktwotarget` 这类会跨敌人重名，写在 `units[<id>].skills` 里） |
| 磁盘新文件 | — | — | **83 个**（16 prefab json + 30 tex webp + 30 tex half + 4 mesh + index.json + textures.json + local-fx.json） |

新增的 4 张纹理：`enemy_sfzhi_01-d1ed720e`、`flipbook_174-ca73cd03`、`special_object_02-49431d3c`、`special_object_02_02-22df3bb5`
（其余 26 张已在本机，按内容重写、条目未动）。`fx/mesh` 0 增量，新增 prefab 复用了本机已有的 mesh 键。

`prefabs` 表（10323）与 `local-fx.json` 的 `fx/prefabs` 组（10337）相差 14 条，**是本批之前就有的**：它们是
`<key>-<hash>` 形式的派生项（`enemy_dugago__2_*`、`buff__fragile_01-*` 等，`fx.py` 对「无自己 prefab 的精英 `_2` 变体」
生成的别名文件），有文件、无 `index.prefabs` 摘要。本批 16 条新增**一条都不在其中**（`inject-report.json` 的
`missingPrefabs: 0`）。

### 同 key 冲突（保留仓库现有，逐条）

**A. 已有 12 个 effect prefab 键**（`--fx-add-only` 直接跳过，文件与描述文件一字未动）：

`enemy_dwlock_attack_hit_01`、`enemy_dwlock_attack_start_01`、`enemy_dwlock_attack_trail_01`、
`enemy_dwlock_skill_hit_01`、`enemy_dwlock_skill_hit_02`、`enemy_dwlock_skill_line_01`、`enemy_dwlock_skill_start_01`、
`enemy_lypa_attack_hit`、`enemy_lypa_attack_start`、
`enemy_lysdb_attack_buff`、`enemy_lysdb_attack_hit`、`enemy_lysdb_attack_start`

→ 6 个敌人里只有 `sfzhi` / `ltnhor_2` / `ltndru` 的 16 个键是全新的；`dwlock` / `lypa` / `lysdb` 的特效**早已在仓库里**，
本批缺的只是 `index.units` 里的登记（这正是它们仍被 coverage 记为缺口的原因）。

**B. 3 条弹道条目不同内容**（保留仓库现有，未覆盖）：

| 键 | 差异 | 判定 |
|---|---|---|
| `projectile_enemy_dwlock` | 仓库版缺 `rolesVersion`，且 behaviours 里缺客户端新字段 `_randomDelayToBornKey` | 语义等价；`rolesVersion` 是 v3 索引「roles 由当前算法算出」的标记，旧条目按设计保留为 legacy |
| `projectile_enemy_dwlock_charge` | 同上（`_mainEffect` 两边都是空串，一致） | 同上 |
| `projectile_enemy_dwlock_line` | 同上（`LassoProjectile`，`_keepAlreadyHitTime` 两边都为 1） | 同上 |

**C. 0 条覆盖、0 条删除**：`index.units/skins/projectiles/skills/prefabs` 与 `local-fx.json` 四组
（`fx` / `fx/prefabs` / `fx/tex` / `fx/mesh`）逐 key 比对，**removed 0 / changed 0**（`inject-report.json`、见 §⑧）。

### index 登记形状（照抄既有 enemy 条目）

`units[<敌人 id>]` = `kind / prefab / rootClass / modes / startEffect / deadEffect / graphic / skills /
projectiles / refs / skin`（+ 有天赋时的 `talents`），与既有 249 个 enemy 条目同形（脚本 `inject-units.mjs`
只做 `if (!Object.hasOwn(index[table], key))` 的并集写入）。挂靠字段：`unit.skin` → `skins[<敌人 id>]`（挂点表），
`unit.projectiles` → `projectiles[...]`，`unit.refs` → `prefabs[...]`。`coverage.mjs` 只认 `fx.units[id]`，
所以「登记」= 往 `units` 里加这 6 条，不需要动 `data/assets.json` / roster。

---

## ④ coverage 前后

`node tools/assets/coverage.mjs --fx --files`（**before** 用「临时摘掉 6 条 units 再跑一次」测得，跑完立刻还原，
`units` 回到 791、逐字节恢复；产物 `coverage-before.json` / `coverage-after.json` / `coverage-final.json`）：

| 版本 | 改前缺失行 | 改后缺失行 |
|---|---|---|
| 第二期下半 | 2 | **2** |
| 第二期上半 | 0 | **0** |
| 第一期下半 | 6 | **0** |
| 第一期上半 | 6 | **0** |
| **fileErrors** | **0** | **0** |

即 **2/0/6/6 → 2/0/0/0**（缺口行 14 → 2，kind 分布 `{enemy:12, token:2}` → `{token:2}`）。

剩下 2 条**不是敌人**，且是 gap.json 自己标 `unsolvable` 的：

```
第二期下半 token token_makoto_orpheus: fx     （俄耳甫斯）
第二期下半 token token_makoto_thanatos: fx    （塔纳托斯）
```

`gap.json` `totals.gaps.solvableByCategory.token = {solvable: 0, unsolvable: 2}` —— 客户端里没有这两个 token 的
可定位 prefab，按红线「找不到的键跳过并列出，不猜」**不处理**。退出码仍为 1（`missing.length` 非 0），这是既有状态。

---

## ⑤ 真浏览器实测：`ofx.spawn` 钩子 + 键名 + 截图 SHA

`PORT=3187 node server/index.js` → `http://127.0.0.1:3187/dev/fx-viewer.html?panel=0`，
包一层 `ofx.spawn` 记录所有真实起播，`stopTicker()` 后手动 `step(1, 1/60)` 推进（共享浏览器窗口 rAF 在后台被暂停），
每个敌人先用 `ofx.lib.preload(<自己的键>)` 预载（**不预载时 `pending` 非 0，命中键不会起播**——第一次跑 dwlock 就踩到，
`spawned` 只有 start/trail、`hit` 一直不出现，预载后 3 个键齐了）。

**6 个敌人全部实测起播，28 个键里 25 个由「敌人真的出手/施法/上场/死亡」触发，另 3 个用 `play(key)` 直接验证可播。**

| 敌人 | 驱动的动作 | `ofx.spawn` 实测键（次数） | 峰值粒子 |
|---|---|---|---|
| `enemy_1201_sfzhi` 墨浪 | 远程普攻（`projectile_enemy_sfzhi`） | `enemy_sfzhi_trail_01`(1)→`enemy_sfzhi_attack_hit_01`(1)；另 `skillCmd('die')` → `enemy_sfzhi_die_01`(1) | 36 |
| `enemy_1249_lysdb` 莱茵生命防卫科 | 近战 combat + 上场天赋 | `enemy_lysdb_attack_start`(1)、`enemy_lysdb_attack_hit`(1)、`enemy_lysdb_attack_buff`(1, `deploy`) | 17 |
| `enemy_1254_lypa` 实验用动力装甲 | 近战 combat（`AbilityRandomGroup`） | `enemy_lypa_attack_start`(2)、`enemy_lypa_attack_hit`(2) | 14 |
| `enemy_1275_dwlock` 萨卡兹王庭军术师 | 远程普攻 + 技能 `deatheye` | 普攻 `enemy_dwlock_attack_start_01`(9/…)→`…trail_01`(8)→`…hit_01`(8)；技能 `enemy_dwlock_skill_start_01`(1)、`enemy_dwlock_skill_line_01`(1)、`enemy_dwlock_skill_hit_01`(1) | 69 |
| `enemy_1373_ltnhor_2` 巫王乐团圆号手 | 普攻 + `form=Enthu` 形态切换 | 普攻 `enemy_ltnhor_attack_start_01`(2)→`…trail_01`(2)→`enemy_ltnhor_attact_hit_01`(2)、`common_radical_01`(1)；Enthu：`enemy_ltnhor_attack_ap_start_01`(1)→`…ap_trail_01`(1)→`enemy_ltnhor_attact_ap_hit_01`(1) | 28 |
| `enemy_1376_ltndru` 残党乐团鼓手 | 普攻 + 技能 `aoeattack`（连打 3 次） | `enemy_ltndru_attack_ap_start_01`(4)、`enemy_ltndru_attack_ap_start_02`(1)、`enemy_ltndru_attack_ap_trail_01`(3)、`enemy_ltndru_attact_ap_hit_01`(3)、`common_radical_01`(1) | 25 |

另外 3 个键（`common_radical_02`、`enemy_dwlock_skill_hit_02`、`enemy_ltndru_attack_ap_start_03`）用
`play(key)` 直接起播确认（`spawn` 1 次 + `liveKeys` 命中：粒子 17 / 69 / 7）。它们在本批登记里都已在 `refs` 中，
只是查看器的单假人单次攻击触发不到（分别是另一支乐团的共用件、技能第二段命中、三连第三段）。

**截图**（`handoff/shots/`，设备像素 2374×1204 截屏后，以「空场景同帧」为基准做像素差取包围盒、加 46px 边距后
**只做裁剪+整数倍放大**，不修图、不叠加）：

| 文件 | 内容 | 尺寸 | SHA256 |
|---|---|---|---|
| `b17-sfzhi-attack.png` | 墨浪 命中瞬间：金色四芒爆点 + 拖尾 + 墨点 | 1668×750 | `0A93B03799EAFACC8A50A49E47409DCA50731CFF70E5E7F7DB3D62D7EFBA262F` |
| `b17-lysdb-attack.png` | 防卫科：灰白星形命中 + 白色斩痕 + 左侧暗色护盾半球 + 黑色碎片 | 1530×807 | `7451EE6DFCF2934BA95F583D9FC91F510C6DAA80FDCDA83361FBD836E5AFFF99` |
| `b17-dwlock-skill.png` | 王庭军术师 技能命中：紫色「魔眼」爆裂 | 1278×584 | `F03F7082853199AD595692299F799ED4E7D7148F6EB187FB3654A510303DD5B0` |
| `b17-ltnhor2-attack.png` | 圆号手 Enthu：金色圆环 + 音符粒子 | 1520×726 | `1C9F89C6C1526C0E8810FA552C605FA8556F5642377DE6559F08734D11EEC937` |
| `b17-ltndru-attack.png` | 鼓手：金色鼓面冲击环 + 音符 | 1532×768 | `AC3FF408239BF5937884DDDC4DAD05ED5AF7713BDD4FB88D1B88615FE9738BA0` |

每张另存未裁剪的整帧 `b17-<enemy>-…-full.png`（同一帧原图，便于核对没裁掉东西）：
`3CDD2EF7…`(sfzhi) / `F76DC460…`(lysdb) / `080773F1…`(dwlock) / `CFB8F4D4…`(ltnhor2) / `3760E1ED…`(ltndru)。

**查看器/引擎侧的一个观察（未改任何代码）**：`enemy_lysdb_attack_buff`（防卫科护盾）用的材质是
`Torappu/Particles/Disturb/Disturb Origin`（`materials.js:44` → `glsl.js` 的 `disturbOrigin`，已实现，不是缺失着色器），
`_MainTex = Special_billro_07-59ca406d`。画面呈现为**边缘柔和、中心偏黑的半球**+黑色三角碎片。这与「防卫科暗色屏障」的
官方观感方向一致，但本机没有官方视频可逐帧对照，故**只记录、不判定、不改素材**。

---

## ⑥ 测试（ℹ）

```
node --test test/render/vfx-*.test.js（23 个文件）
ℹ tests 329   ℹ suites 84   ℹ pass 328   ℹ fail 1
✖ test/render/vfx-reported031.test.js:217  「no effect shader family discards by a board rectangle」
   AssertionError: assert.ok(!fragmentSource(family).includes('u_BoardClip'))
```
→ **既有 1 红，且仍是这一条**（`u_BoardClip` / 板边裁剪，属着色器族断言，与本批的 index 登记无关；本批没碰 `public/js`）。

```
node --test test/assets.test.js          ℹ tests 57   ℹ pass 57   ℹ fail 0   (15648 ms)
node --test test/data.test.js test/data-versions.test.js
                                         ℹ tests 62   ℹ pass 56   ℹ fail 0   ℹ skipped 6
npm run typecheck                        tsc --noEmit --checkJs -p jsconfig.json  → exit 0（无输出）
node tools/sync-static-web.mjs           [sync-static-web] Sync complete: public/ is now fully self-contained!
npm run golden                           golden roster 49 / bonds 46 / fields 22 / matches 21 /
                                         standins 10 / diy 146 scenarios match → ok · 130959 ms
```

**golden 零位移**（敌人特效是纯显示，符合预期；没有任何场景移动，没有 `--update`）。

---

## ⑦ 跳过项与原因

**提取阶段 0 跳过**：28 个键全部在客户端找到（`crawl.json` 的 `missing from client: 0`），全部有描述文件与磁盘文件。

1. **12 个键命中已有 prefab**（§③A）：按只增不删**不动**仓库现有副本；这些键现在通过 6 个 unit 条目被真正引用起来。
2. **3 条弹道条目不同内容**（§③B）：保留现有，逐条记录差异字段。
3. **`index.skills` 不加敌人的技能**：敌人技能节点名（`deatheye` / `attacktwotarget` / `aoeattack`）会跨敌人重名，
   仓库既有 249 个 enemy 条目也一律写在 `units[<id>].skills`。本批照抄该形状，故 `skills` 增量 0 是**设计如此**，不是漏做。
4. **2 个 token 缺口不处理**：`token_makoto_orpheus` / `token_makoto_thanatos`，gap.json 标 `unsolvable`，客户端无可定位 prefab。
5. **形态 `_ap_` 键只在 Enthu 下播**：`ltnhor_2` / `ltndru` 的 `*_ap_*` 挂在 `modes[Enthu]`，靠天赋 `switchMode` 进入。
   本批已在 `unit.talents.switchMode` 里如实登记，并用 `form=Enthu` 实测；**战斗里是否切到 Enthu 由玩法决定，本批不改玩法**。

---

## ⑧ 写入窗口 / 并发 / 回滚

**写入的路径**（严格在允许清单内）：`public/assets/local/fx/**`（83 个文件 + index.json + textures.json）、
`data/local-fx.json`、`data/local-assets.json`（`extract.py` 顺带重写，字节与本批前相同：`cbbb2fea…`）、
`public/data/local-fx.json` + `public/data/local-assets.json`（`sync-static-web`）、`handoff/fx-b17-enemies/**`、
`handoff/shots/b17-*.png`。`public/js`、`server/sim`、`test/`、`tools/` **一个字未改**。

**写入窗口**：2026-11-02 **12:10 → 12:27**（本地）。落笔前每次先看 `git status`：

- 12:12 前 `git status` 已显示**别的会话**在改 `data/{assets,backups,bonds,chess,relicsOverlimit,skins-installed}.json`
  与 `public/data/` 同名文件（`M`），本批**没有主动写过** `data/assets.json`；它由 `test/assets.test.js` 的
  「generated manifest data/assets.json」步骤重新生成（该测试自带此行为），diff 仍是整文件 1 行 JSON，
  且**本批的内容不属于它**（本批不碰 assets 清单）。
- `sync-static-web` 属于项目标准流程，会把 `data/**` 全量同步到 `public/data/**`；因此别的工作区内的在途改动
  （`assets.json` 等）也一并落到了 `public/data/`。这一点在此记录，避免与其它会话的写入窗口混淆。
- `data/local-fx.json`、`public/assets/local/fx/**` 在 `.gitignore` 里（`.gitignore:78` 等），不受 git 影响；
  `public/data/local-fx.json` 与 `public/data/local-assets.json` 是**跟踪文件**，本批使 `local-fx.json` +16 prefab / +4 tex。

**回滚**：`data/local-fx.json` 与 `public/data/local-fx.json` 现在字节相同（`fdce6172469628fc…`）。
回滚 = 把 `public/assets/local/fx/index.json` 里的 6 条 `units[enemy_*]` + 6 条 `skins[enemy_*]` + 4 条
`projectiles[projectile_enemy_*]` 删掉、把 `index.prefabs` / `textures.json` / `data/local-fx.json` 的这 16 + 4 个键删掉、
删掉 83 个新文件，再 `node tools/sync-static-web.mjs`。本批**没有做 git 写**（未 commit / 未 push / 未 stash）。

**本批产物**（`handoff/fx-b17-enemies/`）：

| 文件 | 内容 |
|---|---|
| `SUMMARY.md` | 本报告 |
| `crawl.json` / `crawl.log` | 6 个 unit 条目的完整爬取结果 + 容器索引/爬取日志 |
| `inject-report.json` | units/skins/projectiles/skills 并集写入的前后计数、3 条冲突、引用解析（missing* 全 0） |
| `metrics.json` / `metrics.md` | 28 个键的 nodes / particleSystems / liveParticles / duration / 纹理网格材质，含与 `common_enemy_hit_01` 的对比 |
| `coverage-before.json` / `coverage-after.json` / `coverage-final.json` | coverage 前后实测 |

临时脚本（`tmp/` 下的 `crawl-enemies.py`、`inject-units.mjs`、`metrics.py`、`crop-shots.py`、`index.after.json`、`names.txt`）
**用完即删**，只留上面的产物。

## ⑨ 量化：这批敌人特效到底有多重（vs 既有键）

见 `metrics.md` 全表，摘要：

| 键 | 类别 | particleSystems | liveParticles |
|---|---|---|---|
| `common_enemy_hit_01` | **既有 249 个敌人 unit 共用的默认命中** | 3 | **2** |
| `common_hit_01` | 通用命中 | 5 | 8 |
| `common_enemy_die_01` | 敌人默认死亡 | 2 | 12 |
| `enemy_dwlock_skill_hit_02` | 本批（王庭军术师技能二段） | **14** | **64** |
| `enemy_dwlock_skill_hit_01` | 本批 | 9 | 43 |
| `enemy_ltndru_attack_ap_start_01` | 本批（鼓手） | **17** | 36 |
| `enemy_sfzhi_attack_hit_01` | 本批（墨浪） | 6 | 20 |

本批 28 键 liveParticles 合计 **446**（其中 16 个新 prefab 贡献 **189**）。也就是说：接入前这 6 个敌人播的是
`common_enemy_hit_01`（3 个粒子系统 / 2 个粒子），接入后是 2–17 个粒子系统 / 1–64 个粒子，
**重 1–2 个数量级**——这就是这批「敌人出手几乎看不见特效」的直接原因。
