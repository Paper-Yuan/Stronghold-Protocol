# B 方案：特效「贴地平板」只在 order 0 生效（塔露拉 S3 六块火平面回到单位之上）

**已实施**（2026-11-01）。仓库 `E:\Workbox\系统`，未改 `public/assets/local/fx/**`、`data/**`、`glsl.js`，未改玩法与
golden，无 commit（只做了 `git add`）。临时脚本与中间产物全部落在仓库外 `E:\Workbox\_unpack\fxorder\`，交付物只写
`handoff/shots/` 与本目录。

依据：`handoff/oxi-s3-fire-planes/REPORT.md` §5.3 + `ordering-sim.json`（业主 2026-11-01 选定 B 方案）。

---

## 0. 结论先行

1. **改动是一行判定**：`effect.js` 里 mesh 的贴地规则加上 `mr.layer === 0 && mr.order === 0`，正 `m_SortingOrder`
   不再进 ground pass。`−22/−12` 的两块火平面与所有「本该在单位下」的贴片行为**逐字节不变**。
2. **测试零新增红**：`test/render/**` 改前 `pass 1360 / fail 11`、改后 `pass 1360 / fail 11`，**同一份 11 条**；
   `test/assets.test.js 57/57`；`npm run typecheck` 通过；`npm run golden` **294 个场景全部匹配、零位移**。
3. **影响面实测**：语料 6657 个 prefab 过 `gather` 之后，**1407 个「Default 层 + 正 order + 贴地且近地」的 mesh 条目
   （697 个 prefab）**从 ground pass 移到 over pass；order 0（426 条）、负 order（1692 条）、异层（53 条）**不变**。
4. **抽查 13 个干员/皮肤/对照组，同一帧对照**：只有「贴地 + 正 order」的条目所在的 prefab 变了（改变像素 0…438 px，
   特效局部平移/重排），**两个对照组（野鬃 S2 order −3、瑕光 S3 order 0 + `static_offset`）为 0 px**；没有出现
   「大面积变亮/变暗」或「本该在单位下的东西跑到上面」。
5. **塔露拉 S3 实机同帧对照**：差异全部落在她身上 **66×39 px 的框内、619 px 改变、平均 +18.3 级、峰值 +197 级**
   （423 px 变亮 / 80 px 变暗）—— 火不再被身体挡住。**六块火平面自身：2381 px / +31.0 → 2383 px / +31.0（+2 px，
   不下降）**，其中 `only_5..only_8` 各 +2…+4 px，留在 ground 的 `only_9/only_10` **逐字节不变**。
6. **不回滚**（理由见 §5）。

---

## ① 改的行与语义依据

### 1.1 diff（`public/js/render/vfx/effect.js`）

```diff
@@ -736,7 +736,11 @@ export class Effect {
       if (mr && mr.enabled && mr.mesh && (this.rendOv.get(i)?.enabled ?? true)) {
         const md = this.lib ? this.lib.mesh(mr.mesh) : null;
         if (md && md.submeshes) {
-          const flat = behindUnits(mr.layer, mr.order, def.back) || (isFlatMesh(md, w) && nearGround);
+          // a renderer lying flat on the board goes to the ground pass only where it sorts WITH the units — the Default
+          // layer at order 0, where Unity falls back to distance and the decal loses to the unit standing on it
+          // (isFlatMesh). A positive order is drawn after them (塔露拉 S3's six fire planes at +1…+4 were pushed under
+          // her body); a negative order or a lower layer is already behindUnits.
+          const flat = behindUnits(mr.layer, mr.order, def.back) || (mr.layer === 0 && mr.order === 0 && isFlatMesh(md, w) && nearGround);
```

`behindUnits` 的文档注释同步补了一句适用范围（`effect.js:909-922`）：贴地规则只对「与单位并列」的 renderer 生效。
`docs/design/vfx-format.md` §33.6 与 §33.14 的两处描述、`docs/history/0.3.3.md` §36.7 同步。

### 1.2 为什么是 `layer === 0 && order === 0` 而不是只写 `order <= 0`

- 单位自己的 Spine 渲染器在 **Default 层（0）、order 0**（`behindUnits` 文档，2026-10-15 实测 charpack/chararts）。
- `behindUnits(layer, order, back)` 已经覆盖两种情况：**更低的层**、**同层负 order**（外加 order 0 且
  `static_offset` 后置的 `def.back`）。所以贴地规则本来要做的只剩第三件事：**与单位并列（layer 0 / order 0）时
  Unity 按距离判先后，贴地的贴片因此输给站在它上面的单位**。
- 只写 `order <= 0` 会让「层高于 Default 但 order ≤ 0 的贴地贴片」留在 ground pass（Unity 里层高就是画在后面）；
  `layer === 0` 是硬条件能堵掉这一类。**实测两者在本语料上等价**（异层 + order ≤ 0 的贴地 mesh 条目为 0），
  所以选语义更准的那个，没有额外影响面。
- 负 order 的两块火平面（`−22/−12`）走的是 `behindUnits`，**与本次改动无关**，改后仍在 ground pass（实测见 §3.3）。

### 1.3 明确不动的地方

`isFlatParticles` 那条（粒子系统）**本次不改**：同一口径下有 **4286 个「贴地 + 正 order」粒子条目（1717 个 prefab）**
会受影响，比 mesh 大 3 倍，属于「同一类问题的另一半」，需要单独一轮回归（粒子是绝大多数 prefab 的主体）。上一轮
只按业主选定的 B 方案改了 mesh 这一处，并在注释里写明 mesh 专属。

---

## ② 渲染测试与基线逐条对比

命令：`node --test "test/render/**/*.test.js"`（Node v24.19.0，本机）。基线在**改代码之前**跑了一次留证
（`_unpack\baseline-render.txt` / `baseline-fail-list.txt`），改后同一命令再跑一次（`after-render.txt`）。

| 项 | 改前（基线） | 改后 |
|---|---|---|
| 通过行数（`✔`） | 1360 | 1360 |
| 失败数 | 11 | 11 |
| 失败集合 | 见下 | **逐条同名**（`Compare-Object` 空集） |

11 条既有红（与本次改动无关的既有失败，逐条同名）：

| # | 失败用例 |
|---|---|
| 1 | every pack slot the renderer loads is in the manifest (and on disk) |
| 2 | every fx kind literal in server/sim has an explicit visual |
| 3 | operator attacks with no look-ahead restart once each, including attacks faster than recovery |
| 4 | Provence: one real attack has one visual clip across slow/fast rhythms; late events keep the strike frame |
| 5 | while the model's clips are still measured the unit stays in the atlas with provisional box; then sized from measured |
| 6 | most Back skeletons have no fall, every operator Front skeleton has one |
| 7 | preparation keeps selected skins in hand, temp, board and read-only ally views |
| 8 | on → off → on restores loaded skins, including units first received while hidden |
| 9 | public choices update a running battle, clear it, and override later stale spawn metadata |
| 10 | boss partner views refresh immediately when the setting or local identity changes |
| 11 | no effect shader family discards by a board rectangle (the wall draws whole, as in the official video) |

（第 11 条是 `vfx-reported031` 里 `u_BoardClip` 的既有红，与本次无关；本次相关的是同一批文件里**通过**的
`vfx-skill-fixes`「order 0 的贴地贴片仍在 ground pass / order 2 的锥体在单位之上」与 `vfx-audit031`
「`static_offset` order 0 在单位下、order 10 在上」三条断言。）

其余必跑项：

| 命令 | 结果 |
|---|---|
| `node --test test/assets.test.js` | `tests 57 / pass 57 / fail 0 / duration 34.6 s` |
| `npm run typecheck`（`tsc --noEmit --checkJs -p jsconfig.json`） | 通过（exit 0） |
| `npm run golden` | `roster 49 / bonds 46 / fields 22 / matches 21 / standins 10 / diy 146` 全部 match，**零位移**，219.8 s |
| `node --test test/docs-consistency.test.js test/docs-paths.test.js` | `tests 32 / pass 32 / fail 0` |

---

## ③ 影响面与抽查（同一帧的前后数值）

### 3.1 语料口径（用仓库自身的 `gather`，6657 个 prefab 全扫）

| 一次 gather 里进 ground pass 的 mesh 条目 | 改前 | 改后 |
|---|---|---|
| Default 层 + **正 order** | **1407 条 / 697 prefab** | **0** |
| Default 层 + order 0 | 426 | 426 |
| Default 层 + 负 order | 1692 | 1692 |
| 其它层（−2 / 3 / 6 …） | 53 | 53 |

> 诊断报告里的「1890 个 MeshRenderer / 908 个 prefab」是语料静态统计；这里是过渲染门（节点启用、mesh 在 XY 平面、
> `|z − groundZ| < 0.25`）后的同口径实测，所以数小一些。结论相同：这类条目只占 3579 个 ground mesh 条目里的 39 %，
> 而 60 % 的 ground mesh（order 0 / 负 order / 异层）完全不动。

### 3.2 方法（为什么这些数可信）

**同一帧、同机位**不是靠「两次跑得像」，而是**在同一帧上把另一条规则重算一遍**：把 `Effect.prototype.gather` 的
判定临时替换成另一条规则（`behindUnits || (isFlatMesh && nearGround)` ↔ `behindUnits || (layer 0 && order 0 && flat)`），
其余（单位姿态、相机、粒子、贴图）逐字节不动。两侧都在同一页、同一帧上抓：

- 纯特效帧（`dev/fx-viewer.html`，`play(key, seed 1)` → `step(48, 1/60)` → `gl.readPixels`），
- 实机帧（真服务端 + 真对局，`handoff/oxi-s3-capture.mjs` 的定格手法：冻结 sim + `app.ticker.stop()` +
  手动步进 2 帧，792×360）。

**噪声基线**：同一帧连抓两次，纯特效帧 **0 px** 变化；实机帧只有右上角 HUD 时钟（697…739 × 3…43）会变，战场内容
**0 px**。所以下表的「改变像素」全部来自规则本身。
（反过来也说明：用「改前跑一次 / 改后跑一次」比较是不成立的 —— 部分 prefab 逐次跑就有 ±2400 px 抖动，实测见 §5.2。）

### 3.3 六块火平面（`oxi_skill_03_buff_01`，特效层压黑，同一帧）

| 配置（相对「六块全隐」） | 改前 px | 改前 平均Δ | 改后 px | 改后 平均Δ |
|---|---|---|---|---|
| **六块合计** | **2381** | **+31.0** | **2383** | **+31.0** |
| 只开 node 5（`oxi_03`，order +1） | 563 | +28.1 | 568 | +28.5 |
| 只开 node 6（`oxi_04`，order +2） | 572 | +37.2 | 574 | +37.4 |
| 只开 node 7（`oxi_05`，order +3） | 954 | +17.8 | 958 | +18.1 |
| 只开 node 8（`oxi_06`，order +4） | 723 | +26.9 | 725 | +27.2 |
| 只开 node 9（`oxi_07`，order **−22**） | 930 | +11.0 | **930** | **+11.0** |
| 只开 node 10（`oxi_08`，order **−12**） | 572 | +16.1 | **572** | **+16.1** |
| 整个 prefab（六块全开 vs 黑） | 5816 | +80.6 | 5816 | +80.6 |

读法：**只有 +1…+4 的四块动了（各 +2…+4 px），−22/−12 的两块逐字节不变**，整帧贡献 2381 → 2383 px（+0.08 %），
平均 ΔRGB 不变 —— 即「上升或至少不下降」成立。诊断报告的基线是 2472 px / +31.5（它的抓帧参数与这里差一帧的量级，
同一量级、同一结论）。

整帧（含粒子与地面火片）同一帧只有 **57 px** 变化（平均 16.6 级、峰值 68 级）：在**没有单位**的特效帧里，ground 与
over 两个 pass 之间只隔一层顺序（六块后面紧跟 order 21/31/32 的粒子），所以规则真正可见的地方就是**有单位遮挡时**。

### 3.4 塔露拉 S3 实机同帧（真对局定格，792×360）

| 量 | 值 |
|---|---|
| 改变像素 | **619 px（0.217 % 画面）** |
| 变化框 | **(526, 241) – (592, 280)**，66×39 px —— 正好是她的身体/裙摆 |
| 平均 ΔRGB（改变像素） | **+25.8 级**（带符号 +18.3） |
| 峰值 | **+197 / −17 级**（几乎全在变亮） |
| 变亮 / 变暗像素 | **423 / 80** |

第二次独立实机抓帧（另一 tick）的同帧对照同向：**711 px、平均 34.3、峰值 +227、变亮 493 / 变暗 97（带符号 +27.5）**。
两次都说明同一件事：**火从「贴在她身后被身体挡住」变成「舔到她身上」**，方向与官方 `m_SortingOrder +1…+4` 一致。

### 3.5 8+ 个干员/皮肤抽查（纯特效帧，同一帧；噪声 0 px）

| 干员 / 皮肤 | prefab | ground mesh 条目（改前 → 改后） | 改变 px | 平均Δ | 峰值 | 变亮/变暗 | 带符号均值 |
|---|---|---|---|---|---|---|---|
| 塔露拉 S3 | `oxi_skill_03_buff_01` | 12（+4 正 order）→ 8（0） | 57 | 16.6 | 68 | 14 / 16 | −0.09 |
| 陈 S3 | `chen_skill_03_hit_10` | 3（3）→ 0 | 0 | — | — | — | — |
| 耀骑士临光 S3（时装 epoque#17） | `nearl2_skill_03_buff_03_b_epoque#17` | 7（7）→ 0 | 254 | 7.4 | 37 | 19 / 137 | −3.68 |
| 埃癸斯 S1 | `aigis_skill_01_buff_01_b` | 8（8）→ 0 | 24 | 20.3 | 44 | 22 / 1 | +19.96 |
| 逻各斯 S3（范围） | `logos_skill3_range_01` | 20（6）→ 14 | 0 | — | — | — | — |
| 余 S3 | `yu_skill3_buff_01` | 6（4）→ 2 | 138 | 13.2 | 102 | 25 / 111 | −4.14 |
| 仇白 S1 | `qiubai_skill_01_buff` | 9（6）→ 3 | 5 | 42.0 | 57 | 0 / 5 | −42.00 |
| （索引未归属干员） | `angle_skill_03_buff_back` | 2（2）→ 0 | 73 | 77.4 | 216 | 64 / 3 | +71.38 |
| 佩佩 S3 | `pepe_skill_03_buff_01` | 13（4）→ 9 | 438 | 9.7 | 113 | 10 / 299 | −5.34 |
| 夕（起手） | `dusk_buff_01_start` | 5（5）→ 0 | 3 | 12.3 | 16 | 0 / 3 | −12.33 |
| 号角 S2（起手） | `horn_skill_02_start_03` | 1（1）→ 0 | 0 | — | — | — | — |
| **对照** ·野鬃 S2（order −3） | `wildmn_skill_02_buff` | 3（0）→ 3（0） | **0** | — | — | — | — |
| **对照** ·瑕光 S3（order 0 + `static_offset`） | `blemsh_skill_03_buff` | 19（0）→ 19（0） | **0** | — | — | — | — |

结论：

- **只有「贴地 + 正 order」的 prefab 变了**，而且变化量级是「局部重排」：最大 438 px（佩佩 S3，占画面 0.154 %），
  整帧带符号均值 −5.3…+0.1 级（极小的两例除外：仇白 5 px、angle 73 px，面积占比 ≤0.03 %），
  变亮与变暗方向依材质混合方式而定（`SrcAlpha/OneMinusSrcAlpha` 盖在更亮的内容上会压暗一点，`SrcAlpha/One` 则发亮），
  **没有一处是「整块区域变亮/变暗」**。
- **对照组精确 0 px**：order −3 的野鬃 S2（ground pass 该在最下面）与 order 0 + `static_offset` 的瑕光 S3
  （`behindUnits` 的后置分支）**一个像素都没动** —— 没有出现「本该在单位下的东西跑到上面」。
- 三个 prefab（陈 S3、逻各斯 S3、号角 S2）**条目变了但像素 0**：它们的那几个正 order 贴片在本帧没有落到亮像素上
  （被其它几何完全遮住），属于「行为变了、观感不变」。

---

## ④ 截图清单（`handoff/shots/`，792×360）

| 文件 | 内容 | 字节 | SHA-256 |
|---|---|---|---|
| `fx-order-fire-before-792x360.png` | 塔露拉 S3 姿态循环，**旧规则**（同一冻结帧重算） | 455077 | `d6b690926dc1651618492ce2b11be6dc9d415c81eca7a09d154a6afc130ea704` |
| `fx-order-fire-after-792x360.png` | 同上，**新代码**（shipped） | 455099 | `d2f101ab594488f970970772044a1c5be7a3e1a4d9a43879bbf4705b7be695d8` |
| `fx-order-fire-oldcode-run-792x360.png` | 旧代码**真跑**一局（另一 tick，仅作旁证） | 455960 | `38227e5cb8b6a2668689264bb290ecb42fbb0d3f08daa50371bbae526c4bb575` |
| `fx-order-fire-zoom-792x360.png` | 上面前两张的 4× 放大对照（前 / 后 / 差值×5） | 312752 | `9772dc57df52e101510b981c6e641e2e3e732f94b1e972434a63d47eefc3f7c7` |
| `fx-order-pepe-before-792x360.png` / `-after-` | 佩佩 S3（`pepe_skill_03_buff_01`） | 30584 / 30608 | `4765418a…` / `b534fdf9…` |
| `fx-order-nearl2-skin-before-792x360.png` / `-after-` | 耀骑士临光 S3 时装（`…_epoque#17`） | 20428 / 20424 | `5e367cef…` / `ff1fe018…` |
| `fx-order-aigis-before-792x360.png` / `-after-` | 埃癸斯 S1（`aigis_skill_01_buff_01_b`） | 12883 / 12872 | `ad6400f9…` / `220cec80…` |
| `fx-order-yu-before-792x360.png` / `-after-` | 余 S3（`yu_skill3_buff_01`） | 22693 / 22664 | `11c0b1d6…` / `0ceb7241…` |

完整 64 位 SHA 见 §7 的清单文件（本目录 `shots.txt`）。

**关于「before」的说明（重要，不藏）**：`fx-order-fire-before` 与 `-after` 是**同一个冻结帧**、同一台 Chrome、
同一相机；差别只有一条判定 —— 前者把 `gather` 的判定临时换回旧规则，后者是仓库里的新代码。这样两张图的单位姿态、
粒子、贴图逐字节相同，像素差 100 % 归因于排序规则（§5.2 给了「两次真跑」为什么会引入无关差异的实测）。
旁边那张 `fx-order-fire-oldcode-run` 是旧代码**真跑**的一局，用来旁证同一观感（它的 tick 与上面对不同，故不作为
对照口径）。

---

## ⑤ 是否回滚：**不回滚**

判据逐条对照派单红线：

| 红线 | 实测 | 判定 |
|---|---|---|
| 大面积变亮/变暗 | 纯特效帧：最大 438 px（0.154 % 画面），带符号均值 −5.3…+0.1 级，亮暗依混合方式而定、没有整块区域变化；实机帧：619 px 全在身体框内，带符号 +18.3（变亮为主） | 通过 |
| 明显错层（本该在单位下的跑到上面） | order −3（野鬃 S2）、order 0 + `static_offset`（瑕光 S3）对照组 **0 px**；负 order 火平面 −22/−12 **逐字节不变**；1407 个变更条目全部是「Default 层 + 正 order」 | 通过 |
| 增加既有红 | 11 条 → 11 条，逐条同名 | 通过 |
| golden / 玩法位移 | 294 个场景全部匹配 | 通过 |
| 改素材 / 改数据 | 只改 `effect.js` 一行判定 + 注释 + 两份文档 | 通过 |

## 5.1 仍存在的已知偏差（如实列出）

- **粒子系统的贴地规则未改**：4286 个「贴地 + 正 order」粒子条目（1717 个 prefab）仍进 ground pass，与 Unity 的
  「层→order→距离」不完全一致。这是本轮**有意**留在范围外的一半（影响面 3 倍于 mesh），需要单独一轮回归。
- **纯特效帧里这条规则几乎不可见**（≤438 px / ≤0.15 % 画面）：真实观感差异只在「单位遮住特效」时出现，因此
  「六块火平面是否更亮」这个问题的答案接近「没变」——它本来就不是那道亮火焰（诊断 §4.3）。
- 实机对照的「before」是同一帧上的旧判定重算，不是旧代码另跑一局（理由见 §5.2）。

## 5.2 为什么不用「改前跑一次 / 改后跑一次」

同一份**未改**代码连跑两次 `dev/fx-viewer`（seed 1、48 帧）实测：`oxi_skill_03_buff_01` 整帧 **2418 px 变化**
（nosix 帧也有 1939 px），而 `blemsh_skill_03_buff` **0 px**。也就是说部分 prefab 的粒子/噪声逐次跑就不一样，
用它当「改动前后」的口径会把 ±2400 px 的抖动记到改动头上。改成「同一帧换规则」后噪声为 0 px，结论才站得住。

---

## ⑥ 复现

临时脚本（仓库外 `E:\Workbox\_unpack\fxorder\`，按红线用完即删；下面是它们的手法与仍保留的产物 `scan.json` /
`scan2.json` / `pair\` / `battle\`）：

```powershell
$env:CHROME_PATH='C:/Users/<you>/AppData/Local/Google/Chrome/Application/chrome.exe'
# 语料：用仓库自身 gather 统计 ground pass 条目（改了哪 1407 条）
node _unpack\fxorder\scan2.mjs
# 纯特效帧同帧对照（13 个 prefab，噪声 0 px）
node _unpack\fxorder\pair.mjs <outDir> old
# 实机定格同帧对照（塔露拉 S3 姿态循环，792×360）
node _unpack\fxorder\battle.mjs --out <outDir> --file <after.png> --emulate old --pairfile <before.png>
```

## ⑦ 交付清单

- 本报告 `handoff/fx-order-flat-sort/REPORT.md`
- `handoff/fx-order-flat-sort/shots.txt`（12 个文件的字节数 + SHA-256）
- `handoff/shots/fx-order-*.png`（12 张）
- 代码：`public/js/render/vfx/effect.js`（1 行判定 + 注释）；文档：`docs/design/vfx-format.md`（§33.6 / §33.14）、
  `docs/history/0.3.3.md`（§36.7）
