# 塔露拉 S3 姿态特效 `oxi_skill_03_buff_01`：六块火平面为什么几乎看不见

**只读诊断**（2026-11-01）。仓库 `E:\Workbox\系统`；未改 `public/assets/local/fx/**`、`data/**`、`glsl.js`，
无 git 写；临时脚本与截图全部落在仓库外 `E:\Workbox\_unpack\fireOxi\`；本目录只写 `handoff/`。

---

## 0. 结论先行

**不是贴图挂错、不是合并错、不是没绑定、也不是公式没对齐。**

1. **数据侧逐字节等于客户端**：`oxi_skill_03_buff_01.json` 的 25 个节点、20 个材质全部一致；prefab 引用的 **32 张贴图
   与客户端 sha 完全相同**；6 个 mesh 的 positions/uv0/colors 也完全相同（材料见 §3）。我用 `tools/local-extract` 的
   `fx.py` 从本机客户端（`battle/prefabs/effects/oxi.ab`，客户端版本 `26-10-20-11-10-38`）重新导出了一份做对照，
   与仓库里那份**无一处差异**。
2. **运行时绑定正确**：真浏览器里这 6 个材质都编译成 `ramDisturbCd`（无 fallback），每个材质 4 条贴图全部绑上
   （`flow_335/flow_65`、`whispr_mask/mask_rammask_22`、`flow_67/flow_38`、`flow_102/flow_104`），uniform 值与 prefab
   完全一致，混合状态与 prefab 的 pass 一致（§4）。
3. **所以它们“看不见”的原因只有一个：官方数据本身把它们写成了一个弱 alpha 的叠层。** 逐像素
   `alpha ≈ 0.05–0.16` —— 由四个乘性衰减项叠出来（`flow_65` α≈0.27 × `_RamTex` 遮罩 α≈0.27 × `_MainColor.a` 0.56–1.0
   × 溶散 0.6–1，再 ×2），我们在浏览器里跑出**同样的数**（实测每个平面只把落到的像素抬 +12…+32 级，六个合计
   +31.5 级 / 0.87% 画面，§4）。**这六块平面从来不是那道“亮火焰”的主体**：同一 prefab 里真正亮的是 node 3
   `ground01`（780×220 的地面火片 `fx_allow_1024_special_object_oxi_01`，单独就 1864 px / 平均 **+80.1** 级）
   与火粒子系统（2482 px / +35.3），六块火平面（2472 px / **+31.5**）的强度只有地面火片的 **0.39 倍**（§4.3）。
4. **我们这边另有一处与官方不一致的排序行为**（可修，但不是主因）：这 6 块被 `isFlatMesh && nearGround` 判成
   “贴地平板”，塞进 ground pass 画在单位**下面**；官方凭 `m_SortingOrder` +1…+4 是画在单位**上面**。实测影响很小
   （给 28×46 px 的替身挡住，只吃掉火焰 91/2517 px，§5.3），属于“行为不一致”而不是“看不见”的原因。

> 一句话根因：**六块火平面的材质/贴图/绑定/公式都对，是它们自己的 alpha 预算（≈0.05–0.16）决定了它们只能是一层
> 淡红雾；那道亮火焰不在它们身上，而在同 prefab 的地面火片与火粒子系统上。**

---

## 1. 六块火平面：从 prefab 逐块读出的材质

`prefabs/oxi_skill_03_buff_01.json` → 节点 5/6/7/8/9/10（三簇火，每簇「本体 + `_add` 加色层」；6/8/10 是 5/7/9 的
子节点，z+0.1）。六块全部是 `meshRenderer` + `meshFilter`，各 1 个材质，shader 都是
`Torappu/Particles/Ram/Disturb(CustomData)`，queue `Transparent`，`zTest Disabled`、`zWrite false`、`cull Off`。

| 节点 | 名字 | mesh | 材质 | `_MainTex` (st) | `_RamTex` (st) | `_DissolveTex` (st) | `_MainColor` | `_Opacity` | `_Premultiply` | blend (src/dst) | order |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 5 | `fire_01` | `general_plane_06` | **oxi_03** | `flow_335` (0.8, 0.45) | `whispr_mask` (−1, 1) | `flow_67` (0.6, 0.5) | (0.7736, **0**, 0.0387, **0.5647**) | 1 | 5 | SrcAlpha / OneMinusSrcAlpha | **+1** |
| 6 | `fire_01_add` | `general_plane_06` | **oxi_04** | `flow_335` (0.8, 0.45) | `whispr_mask` (−1, 1) | `flow_67` (0.6, 0.5) | (1, 0.4814, 0.2774, **1**) | 1 | 5 | SrcAlpha / **One** | **+2** |
| 7 | `fire_02` | `general_plane_58` | **oxi_05** | `flow_65` (2, 1.6) | `mask_rammask_22` (−1, 1) | `flow_38` (1, 0.5) | (0.9925, 0.074, 0.0431, **0.6196**) | 1 | 5 | SrcAlpha / OneMinusSrcAlpha | **+3** |
| 8 | `fire_01_add` | `general_plane_58` | **oxi_06** | `flow_65` (2, 1.6) | `mask_rammask_22` (−1, 1) | `flow_38` (1, 0.5) | (1, 0.4609, 0.2472, **0.8078**) | 1 | 5 | SrcAlpha / **One** | **+4** |
| 9 | `fire_03 (1)` | `general_plane_50` | **oxi_07** | `flow_65` (5, 1.2) | `mask_rammask_22` (−1, 1) | `flow_38` (1.2, 0.5) | (0.9925, 0.074, 0.0431, **0.6471**) | 1 | 5 | SrcAlpha / OneMinusSrcAlpha | **−22** |
| 10 | `fire_01_add` | `general_plane_50` | **oxi_08** | `flow_65` (5, 1.2) | `mask_rammask_22` (−1, 1) | `flow_38` (1.2, 0.5) | (1, 0.5216, 0.3302, **1**) | 1 | 5 | SrcAlpha / **One** | **−12** |

六个材质的 `_RamTexChannel` / `_MainTexChannel` / `_DissolvTexChannel` **全部 = 0**（0 = 整条 RGBA 取样，见
`handoff/ram-disturb-align/REPORT.md` §1 与 `ps_4_0` 汇编 `eq r3.xyzw, cb0[7].wwww, l(0,1,2,3)`）。
`_RamTex.st = (−1, 1, 0, 0)` 是**镜像**（u 翻向），与 `_MainTex.st` 不同 → 遮罩走独立 UV 流，我们的实现已对齐。

> 关于 `_PremultiplyAlpha = 5`：这不是解码串位，客户端 `m_SavedProperties.m_Floats` 里就是 5（重导出同一份）。
> 汇编 `lt r1.x, cb0[13].w, l(1.5)` 判定 `< 1.5` 才走 premultiply 分支，所以这六个材质走的是**直出**分支
> （`rgb = 2·t.rgb`，alpha 不变），我们 `glsl.js:123 premul()` 的判断方向与之相同 → 一致，不是暗一档的原因。

三块 mesh 的实际尺寸/顶点色（决定「有多大」「有没有被顶点色再压一遍」）：

| mesh | 顶点数 | 本地包围盒 X / Y | 顶点色 | 节点缩放 | 世界尺寸（约） |
|---|---|---|---|---|---|
| `general_plane_06`（5/6） | 84 | −0.585…9.478 / −0.911…3.649 | **无**（→ vcol=1） | 0.1416 × 0.108 | 1.42 × 0.49 |
| `general_plane_58`（7/8） | 28 | −1.386…1.209 / −0.242…1.123 | 有，α 均值 **0.857** | 0.62 × 0.43 | 1.61 × 0.86 |
| `general_plane_50`（9/10） | 218 | −0.304…0.433 / −0.296…0.370 | 有，α 均值 **0.547** | 2.45 × 2.09 | 1.80 × 1.39 |

---

## 2. 贴图核对：像素 alpha 统计

`public/assets/local/fx/tex/*.webp`（Pillow，`RGBA`，min / mean / max，以及 a>0、a≥128 的占比）：

| 用途 | 文件（key） | 尺寸 / 编码 | α min | α mean | α max | α>0 | α≥128 |
|---|---|---|---|---|---|---|---|
| 5/6 主 | `flow_335-6e306020` | 256² DXT5 | 6 | **108.7** | 246 | 100% | 35.9% |
| 7/8/9/10 主 | `flow_65-92cac887` | 128×64 DXT5 | 24 | **69.0** | 246 | 100% | **4.5%** |
| 5/6 遮罩 | `whispr_mask-80bb82af` | 64² DXT5 | 0 | **80.0** | 241 | 94.0% | 28.4% |
| 7/8/9/10 遮罩 | `mask_rammask_22-2a6748a5` | 256² DXT5 | 0 | **68.3** | 226 | 92.1% | 23.4% |
| 5/6 溶散 | `flow_67-a2340e3d` | 256² DXT1（无 α） | R 13 | R 126.1 | R 241 | — | R≥128 51.6% |
| 7/8/9/10 溶散 | `flow_38-3622a5b0` | 128² DXT1（无 α） | R 7 | **R 57.6** | R 255 | — | R≥128 11.0% |
| 5/6 扰动 | `flow_102-5bc39624` | 512² DXT1 | R 14 | R 119.9 | R 249 | — | 44.4% |
| 7/8/9/10 扰动 | `flow_104-69bab45c` | 256² DXT1 | R 16 | R 77.9 | R 255 | — | 14.1% |

要点：

* **两张 `_RamTex` 遮罩（`whispr_mask` / `mask_rammask_22`）不是“几乎全透明”的废图，也不是纯黑图**：它们是
  **RGB 全 255、只有 alpha 有形状**的软遮罩（α 均值 0.27–0.31，中心能到 0.88–0.95）。因为 `_RamTexChannel=0`
  取整条 RGBA、公式里 `ram` 同时乘 rgb 和 a，所以这两张遮罩**只压 alpha、不改颜色**。α 均值 0.27 → 等于给这四块
  各打一次 **×0.27** 的折扣（见 §5 消融：去掉遮罩 → 亮度 ×1.9）。
* `flow_65`（7/8/9/10 的主贴图）本身也只有 **α 均值 0.27**、且只有 4.5% 的像素 α≥128 —— 主贴图**再乘一次 0.27**。
* 两张溶散图 `flow_38`（R 均值 0.226）配合 `_Amount 0.044/0.146` + `_BorderWidth 0.091/0.163`，在线性
  `dissolveMask` 下大致给出 0.6–1.0 的额外折扣。

`handoff/oxi-s3-fire-planes/fig-alpha-maps.png`（从左到右：`flow_65`、`flow_335`、`whispr_mask`、`mask_rammask_22`
的 alpha 通道）直观看到“主贴图稀疏 + 遮罩是个软团”。

---

## 3. 客户端 vs 我们：逐字节一致（“合并时被改了/挂错贴图”假设被否掉）

做法：用仓库自带导出器从本机客户端重新导出同一个 prefab，输出到仓库外
（`E:\Workbox\_unpack\fireOxi\client\fx\`），再和 `public/assets/local/fx/` 对比。

| 对比项 | 结果 |
|---|---|
| 节点树（25 个节点的 name/parent/pos/rot/scale/meshFilter/meshRenderer） | **完全一致**（脚本零差异输出） |
| 20 个材质的 shader / floats / colors / textures(+st) / passes / queue / keywords / defaults | **完全一致**（含上表六块：`_MainColor`、`_Opacity`、`_PremultiplyAlpha`、`_RamTex` 指向、`_RamTex_ST` 全同） |
| prefab 引用的 32 张贴图 | **32/32 字节相同**（`sha256` 相同，尺寸、α 均值全同） |
| 6 个 mesh（positions/normals/uv0/colors/submeshes） | 字段**完全一致**（`general_plane_06`/`Plane009`/`Plane001` 客户端也没有顶点色数组，不是我们丢的） |

所以：**我们合并进来的那份没有被改、没有挂错贴图、也没有丢顶点色。** 客户端侧独立重导出得到同一份数据。

> 时间戳：对比在 2026-11-01 21:38 与 21:58 各做一次（两份结论相同）。期间 B5 任务正在重写 fx 索引/贴图
> （`fx/tex`、`fx/prefabs` 的大量文件 mtime 在 21:2x–21:5x），本单只读、未参与那些写入；两次复检
> `oxi_skill_03_buff_01.json` 与 32 张贴图均仍与客户端一致。

---

## 4. 运行时实际绑定（真浏览器 / 真 WebGL2）

手法：`node` 起 `test/e2e/client.mjs` 的 `startRealServer`，无头 Chrome 打开 `/dev/fx-viewer.html`，
`window.__fx.play('oxi_skill_03_buff_01')` 后手工推进 48 帧（t=0.8 s，tier=`full`），再：
① 读 `ofx.glr._plan()` 与 `ofx.lib.texture()` 的实际绑定；② 用 `gl.readPixels` 取回像素；
③ 用 `effect.rendOv` 逐节点消融（注意：改了可见性必须再走一次 `ofx.update(0)`，否则 `_prepare` 的帧缓存不刷新）。

### 4.1 实际绑定（六块逐一）

| 节点 | family | fallback | 绑定的贴图（sampler 顺序） | 关键 uniform |
|---|---|---|---|---|
| 5 oxi_03 | `ramDisturbCd` | **无** | flow_335 / flow_102 / whispr_mask / flow_67（全部 `bound:true`） | `_MainColor`(0.7736,0,0.0387,0.5647)、`_Opacity`1、`_RamTexChannel`0、`_PremultiplyAlpha`5、`_Amount`0.026、`_BorderWidth`0.09、`_MainTex_ST`(0.8,0.45)、`_RamTex_ST`(−1,1) |
| 6 oxi_04 | 同上 | 无 | 同上 | `_MainColor`(1,0.4814,0.2774,1)、`_Amount`0.276、`_BorderWidth`0.345、其余同 5 |
| 7 oxi_05 | 同上 | 无 | flow_65 / flow_104 / mask_rammask_22 / flow_38 | `_MainColor`(0.9925,0.074,0.0431,0.6196)、`_MainTex_ST`(2,1.6)、`_Amount`0.044 |
| 8 oxi_06 | 同上 | 无 | 同上 | `_MainColor`(1,0.4609,0.2472,0.8078)、`_Amount`0.146 |
| 9 oxi_07 | 同上 | 无 | 同上 | `_MainColor`(…,0.6471)、`_MainTex_ST`(5,1.2)、`_Amount`0.044 |
| 10 oxi_08 | 同上 | 无 | 同上 | `_MainColor`(1,0.5216,0.3302,1)、`_Amount`0.146 |

混合状态：5/7/9 = `src=SRC_ALPHA(5) dst=ONE_MINUS_SRC_ALPHA(10)`；6/8/10 = `src=SRC_ALPHA(5) dst=ONE(1)` —— 与 prefab
`passes[0].blend` 逐值相同。整帧统计：`draws 25 / particles 98 / systems 10 / programs 4 / textures 35 (7 MB)`，
console 0 error、`gl.getError()=0`。逐帧 draw list 里六块的 `kind=mesh、count=1、order=1/2/3/4/−22/−12`，全部落在
`ground` pass（见 §5.3）。

### 4.2 逐节点像素贡献（792×360，特效层压在纯黑上；基线 = 同一帧把六块隐藏）

| 配置 | 亮起像素 | 占画面 | 平均 Δ（max 通道） | 峰值 Δ |
|---|---|---|---|---|
| 整个 prefab（全部节点） | 5936 | 2.08% | **80.0** | 255 |
| 去掉六块（`nosix`，其余全开） | 5879 | 2.06% | **70.2** | 255 |
| **六块合计**（相对 nosix） | **2472** | **0.87%** | **31.5** | 216 |
| 只开 node 5 | 572 | 0.20% | 23.8 | 136 |
| 只开 node 6 | 624 | 0.22% | 31.8 | 212 |
| 只开 node 7 | 915 | 0.32% | 19.0 | 119 |
| 只开 node 8 | 696 | 0.24% | 30.7 | 170 |
| 只开 node 9 | 969 | 0.34% | 12.3 | 121 |
| 只开 node 10 | 643 | 0.23% | 17.6 | 164 |

读法：六块**确实在画**，并且占了整个特效亮起像素的 42%（2472 / 5936），但**对比度只有其余部分的 0.4 倍**
（31.5 vs 70.2）。派单里的 “2147 px / 区域 2.5%” 与我这里 “2472 px / 画面 0.87%” 是同一件事（区域口径不同）。

`fig-six-planes.png`：左=去掉六块、二=全开、三=两者差值（×4 放大）、四=把 §5 三个衰减项全部放松后的样子——
差值和第四张就是六块实际画出来的“火焰舌”。

`fig-effect-over-black.png`：整个 prefab 压黑底的样子——可见的是一条**贴地的火**（node 3 地面火片 + 粒子 + 火花），
不是竖起来的火柱。

### 4.3 同一帧里“谁最亮”（基线 = 同一帧把所有 mesh 节点关掉，只留粒子系统）

| 配置 | 亮起像素 | 占画面 | 平均 Δ | 峰值 Δ |
|---|---|---|---|---|
| 只留粒子系统（mesh 全关） | 2482 | 0.90% | 35.3 | 255 |
| **只开 node 3**（地面火片 `oxi_01`，780×220） | 1864 | 0.70% | **80.1** | 229 |
| **六块火平面合计** | 2472 | 0.87% | **31.5** | 216 |
| 所有 mesh 节点（3/4/5…22） | 5833 | 2.00% | 68.1 | 255 |
| 所有 mesh 节点但去掉 node 3 | 5576 | 2.00% | 54.3 | 255 |

→ 六块火平面的强度只有**一块**地面火片的 **0.39 倍**（31.5 vs 80.1），也就和粒子系统相当。这解释了观感：
我们看到的“火”是脚下那条火片，六块竖平面只是它上方一层淡红雾。

---

## 5. 根因

### 5.1 判定（一句话）

**六块火平面的材质、贴图、mesh、运行时绑定与官方公式全部正确；它们“几乎看不见”是因为官方数据把这些平面的
alpha 预算本身压到逐像素 0.05–0.16（四个乘性衰减项），因此任何忠实实现里它们都只能是一层淡红雾——那道亮火焰
不在它们身上，而在同一 prefab 的地面火片（node 3）与火粒子系统上。**

### 5.2 分项归因（在真渲染里逐项放松，相对 nosix 的同一帧）

| 改动（只改六块的材质副本） | 亮起像素 | 平均 Δ | 相对现状 |
|---|---|---|---|
| 现状 | 2472 | 31.5 | ×1.00 |
| 把 `_RamTex` 换成 white（撤销遮罩） | 3746 | 60.6 | **×1.92** |
| `_MainColor.a` → 1 | 2627 | 37.6 | ×1.19 |
| 撤掉溶散（`_Amount`0、`_BorderWidth`1） | 2882 | 45.9 | ×1.46 |
| 三项同时放松 | 4326 | 89.3 | ×2.83 |

解析复核（`analytic.json`，用真实贴图按 `ramDisturbCd` 公式逐 texel 算，vcol=1）：
oxi_03 α 均值 0.164 / p95 0.611；oxi_04 0.122 / 0.453；oxi_05 0.078 / 0.291；oxi_06 0.052 / 0.315；
oxi_07 0.073 / 0.285；oxi_08 0.057 / 0.276 —— 与 §4.2 实测的 ΔRGB（12–32 级 ≈ 0.05–0.13 × 255）**同一量级**，
说明浏览器里的乘法链没有多乘也没有少乘。

### 5.3 顺带发现的一处不一致（不是主因，但确实是我们的行为与官方不同）

`effect.js:739` 的 `const flat = behindUnits(layer, order, def.back) || (isFlatMesh(md, w) && nearGround);`
对**正 sortingOrder** 的 mesh 也生效。这六块判成“贴地平板”后全部进 `ground` pass，而
`render/app.js:323` 的层序是 `… groundFx, vfxGround, fxNormal, units, fxAdd, vfxOver …` —— 也就是
**六块全部画在单位下面**。官方这六块的 `m_SortingOrder` 是 **+1/+2/+3/+4（node 5/6/7/8）与 −22/−12（node 9/10）**：
按 Unity「排序层 → 层内 order → 距离」的规则，+1…+4 的四块应排在单位（layer 0 / order 0）**之后（画在身上）**，
−22/−12 的两块才在单位之下。我们把这六块**一律压到单位之下**，等于把“舔到身上的那四块”也藏到她身后。

实测影响：在特效层与 over pass 之间插一个 28×46 px 的“替身身体”（正好盖住她躯干），
六块火焰 2517 个亮像素里只有 **91 px（3.6%）** 被它遮住（`ordering-sim.json`）——因为火焰的亮部在身体周围/脚下，
不在躯干正上方。所以这处不一致**放大不了“看不见”**，但它决定了“火有没有舔到身上”这一观感，建议单独修。

### 5.4 还剩什么没有解释（诚实边界）

如果官方实机的那道火确实比我们这几层亮一个量级，那么剩下的差只可能来自两处，**都不在已解包的资产里**：

* **(a) 亮部根本不是这六块**：同一 prefab 的地面火片 + 粒子系统才是主体（我们已经在画：2.06% 画面 / 平均 +70）。
  要坐实这一点，需要一张官方同机位截图做同口径对比。
* **(b) 官方渲染管线有 HDR 累积 + Bloom/后处理**，我们这边是 8 bit 画布、没有后处理：`alpha≈0.1、rgb≈2×0.5`
  的加法叠层在 HDR 里会突破 1 并被 bloom 拉成“亮火焰”，在 LDR 里就只是 +30…+80 级的一层雾。
  现有资产里**没有**这条证据（六块的 shader 不是 `Torappu/Particles/Bloom/*` 家族，材质里也没有 bloom 参数），
  所以只能列为“未验证的假设”，不能当作结论。

---

## 6. 修法建议与影响面（本单不改文件，等 B5 写完再动）

| # | 建议 | 影响面 | 风险 / 备注 |
|---|---|---|---|
| 1 | **不动数据**。六块材质是官方原样，改 `_MainColor.a`/`_RamTex`/`_Amount` 只为“更好看”就是伪造素材，违反既定红线 | — | 若要视觉接近官方，只能引擎侧解决（见 3） |
| 2 | **修 5.3 的排序**：`flat` 只在 `order === 0` 时套用（`order > 0` 一律进 over pass）；即 `isFlatMesh && nearGround && order === 0` | 语料里 **1890 个**「贴地 + sortingOrder>0」的 MeshRenderer，分布在 **908 / 6657** 个 prefab（脚本统计，`E:\Workbox\_unpack\fireOxi`） | 行为级改动，需要一轮渲染回归（至少：塔露拉 S3、野鬃 S2、瑕光 S3、泥岩护盾，以及 `test/render/**` 里已有 11 项既有红不得增加） |
| 3 | **若目标是“亮火焰”观感**：那是渲染管线能力（HDR 累积 + bloom 后处理 / FX 层单独高动态范围合成），不是这几张贴图能给的；工作量与影响面都远超本单，建议单独立项评估 | 全特效层 | 现有 `glsl.js` 家族无需改；需要在 `gl.js` 之外加一层离屏 HDR + 亮度提取/模糊合成 |
| 4 | 需要坐实 (a)/(b) 时：取一张官方同机位（同缩放、同帧）截图，按本报告 §4.2 的口径量“六块区域的 ΔRGB 与覆盖率”再对比 | — | 只需一张图，不需要改代码 |

**明确不改**：`public/assets/local/fx/**`（贴图/prefab/mesh/index）、`data/**`、`public/js/render/vfx/glsl.js`。

---

## 7. 复现（脚本都在仓库外，只读仓库）

```powershell
# 1) 从客户端重新导出同名 prefab 到仓库外（对照用）
C:\Users\J1825\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe E:\Workbox\_unpack\fireOxi\client_export.py
# 2) 逐字节对比（材质 / 32 张贴图 / 6 个 mesh）
... E:\Workbox\_unpack\fireOxi\diff_prefab.py
... E:\Workbox\_unpack\fireOxi\diff_tex_mesh.py
# 3) 贴图 alpha 统计 / 公式解析复核
... E:\Workbox\_unpack\fireOxi\texstats.py
... E:\Workbox\_unpack\fireOxi\analytic.py
# 4) 真浏览器：绑定 + 逐节点消融 + 三项放松 + 排序替身实验
$env:CHROME_PATH='C:/Users/J1825/AppData/Local/Google/Chrome/Application/chrome.exe'
node E:\Workbox\_unpack\fireOxi\probe2.mjs      # 运行时绑定（runtime-bind.json）
node E:\Workbox\_unpack\fireOxi\probe8.mjs      # 逐节点 + 变体（runtime-ablation.json, px_*.png）
node E:\Workbox\_unpack\fireOxi\probe10.mjs     # 排序替身（ordering-sim.json）
```

本目录的证据文件：`runtime-bind.json`（运行时绑定原文）、`runtime-ablation.json`（逐节点/变体像素）、
`ordering-sim.json`（排序替身）、`texstats.json`、`analytic.json`、`drawlist.json`（一帧的 draw list），
图：`fig-six-planes.png`、`fig-alpha-maps.png`、`fig-effect-over-black.png`、`fig-battle-crop.png`。

**证据强度**：数据一致性是**字节级**；绑定是**运行时实测**；公式链是**汇编级**（`ps_4_0` 逐条，见
`E:\Workbox\_unpack\shaders\Torappu_Particles_Ram_DisturbCustomData.dxbc2.ps.asm.txt`：`mul r3×cb0[12]×v2`、
`mul r2×r3(ram)`、`mul r0.yzw = r2.xyz×2`、`dp2 r1.x = r2.w×(2·_Opacity)`、`round_ne`/`div_sat` 的溶散、
`lt _PremultiplyAlpha,1.5` 的分支——与 `glsl.js:315-331` 逐条对应）。
**未验证**：官方实机的实际像素（无截图）与官方是否有 HDR/bloom 后处理（资产里无证据）。
