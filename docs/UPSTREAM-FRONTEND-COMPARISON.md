# 三方前端设计对比：原始上游 / isomerpoi 联机服务端 / 本项目

> 对比对象
> - **A ＝ 原始上游** [sganggs/Stronghold-Protocol](https://github.com/sganggs/Stronghold-Protocol)（本地 `upstream/master` = `8c3c66960` "r102"；`public/` 用 `git archive upstream/master public` 导出到 `tmp/upstream-cmp/orig-public/public`）
> - **B ＝ 上游社区** [isomerpoi/Stronghold-Protocol-Server](https://github.com/isomerpoi/Stronghold-Protocol-Server)（`git clone --depth 1`，HEAD = `28a1d71`；仓库自述基于 sganggs v0.3.3 / `f07b896`，2026-12-05 首公）
> - **C ＝ 本项目** Paper-Yuan/Stronghold-Protocol（工作区 `E:\Workbox\projects\Stronghold-Protocol\系统`）
>
> 口径：A 取 `public/` 树；B 取仓库根 `public/`；C 取工作区 `public/`（不含 `public/assets/` 等巨型素材目录的逐文件统计，素材只记顶层目录）。
> 标记：`[实测]` = 有命令/行号可复核；`[推断]` = 由代码结构推断，未运行时验证。
> 测量脚本：`tmp/fe-stats.mjs`、`tmp/fe-overlap.mjs`、`tmp/fe-diff-common.mjs`、`tmp/fe-tokens.mjs`、`tmp/fe-features.mjs`、`tmp/final-numbers.mjs`（`tmp/` 不入库，可按需重跑）。

---

## 0. 一句话结论

**三方不是三种设计，而是同一套 sganggs 血缘的三次分叉。** 框架层（Preact 10 + htm、零构建 ESM + importmap、CSS 变量主题、WebSocket JSON 帧）三边一致；真正分叉的只有四件事：主题/皮肤怎么承载、渲染器怎么版本化、共享层怎么复制、工程化强度到哪一步。

且必须纠正一个容易误判的前提：**本项目的界面层已经有一大半是 B 的皮肤。** `public/css/iso-skin/official-pages.css` 与 B 的 `js/ui-themes/20261112-r1/initial/css/screens/official-pages.css` 归一化后词元重合 **96.0%**（308,812 B vs 266,168 B）`[实测]`。所以"三方对比"的真实结构是：**A 是血统，B 是被移植进来的那一支，C 是移植后再长出的分支**。

---

## 1. 血缘与分叉点

| 指标 | A∩B | A∩C | B∩C | A∩B∩C |
| --- | --- | --- | --- | --- |
| 前端同名代码文件（js/mjs/css/html） | 314 | 339 | 483 | **314** |

`[实测]` `tmp/fe-overlap.mjs`：A=438、B=894、C=751 个前端代码文件；只存在于 A 的 124 个、只存在于 B 的 580 个、只存在于 C 的 412 个。

共同文件的内容分叉：314 个里 **85 个三边逐字节相同，229 个已分叉** `[实测]` `tmp/fe-diff-common.mjs`。分叉形态很有信息量——`js/assetPack.js`、`js/assetDownload.js`、`css/screens/guide.css`、`css/screens/stats.css` 呈 **B=C≠A**，说明 B 与 C 从同一个比 A 更早的基线快照分出，之后各自演化；`js/battle/metrics.js`、`js/render/boardArt.js` 呈 **A=B≠C**，说明这些是 A 侧后续修的，C 没跟上。

补充事实（对本项目历史而言很重要）：

- **isomerpoi 本身就是 sganggs 上游的 UI 大拆分作者**：本仓历史里有 `34c9b7a9d Merge PR #878 …（@isomerpoi）`、`db8e226d2 0.3.2: merge the #643 UI splits by @isomerpoi (PRs #811 #812 #813 #814 #827 #828)`、`07f650afd 0.3.1: merge isomerpoi's split of the old UI PR #643`。`[实测]` `git log --all --grep=isomerpoi`
- 本项目另外主动吸收了 B 的两块资产：
  - 皮肤：`7dfa43c39` 之后的 `public/css/iso-skin/`（10 文件 872 KB）与 `public/js/screens/*-classic.js`（经典界面并存轨）。
  - 渲染器：`7dfa43c39 feat(regulation): 接入 isomerpoi 规程渲染器 render-guicheng`。
  - `[实测]` `git log --oneline --all --grep="isomerpoi" -i`

---

## 2. 规模对比（同一口径实测）

| 指标 | A 原始上游 | B isomerpoi | C 本项目 |
| --- | --- | --- | --- |
| 前端 CSS | 30 文件 / 14,848 行 / 1,094 KB | 65 文件 / 50,585 行 / 4,777 KB | 63 文件 / 35,718 行 / 3,083 KB |
| 前端 JS(+mjs) | 397 文件 / 114,197 行 / 6,271 KB | 826 文件 / 284,426 行 / 16,846 KB | 1,172 文件 / 365,762 行 / 18,382 KB |
| HTML 入口页 | 11 | 3 | 40 |
| htm 模板 `html\`` | 2,475 处 / 100 文件 | 5,949 处 / 202 文件 | 3,028 处 / 140 文件 |
| `innerHTML` 直写 | 8 处 | 37 处 | 8 处 |
| `document.createElement` | 56 | 202 | 128 |
| i18n 键数（en） | 2,875 | 2,376 | 3,450 |

`[实测]` `tmp/final-numbers.mjs`、`tmp/tpl-usage.mjs`。注意 B 的 CSS 行数是 C 的 1.4 倍，主要来自 `js/ui-themes/20261112-r1/` 里的**整套源码级皮肤副本**（119 文件 / 66,888 行 / 5,268 KB）`[实测]` `tmp/group-lines.mjs`——那是"一份 UI 被抄了 6 遍"的代价，不是设计更细。

一个必须标注的坑：早先的关键词矩阵（`tmp/fe-features.mjs`）噪声很大，`抽卡 gacha` 一行统计的是 `draw` 子串（命中 canvas 绘制调用），该行作废；其余行只能当粗略覆盖度参考，不能当功能清单。

---

## 3. 技术栈与工程形态

| 维度 | A | B | C |
| --- | --- | --- | --- |
| UI 框架 | Preact 10 + htm 3（`public/js/ui/components.js` 统一出口） | Preact 10 + htm 3 | Preact 10 + htm 3（`public/js/ui/components.js`，62 KB，40 个 export）`[实测]` |
| 加载方式 | `importmap` → `/vendor/{preact.module.js,hooks.module.js,htm.module.js}` + `modulepreload` | index.html 里 5 条原始 importmap 条目**不生效**，真正生效的是 manifest 的 `sharedImports` 120 条 + 各 profile 10~50 条 | `importmap` 3 条 + 4 个 `modulepreload` `[实测]` `public/index.html:96-98` |
| 构建 | 无构建、无打包 | 无构建、无打包，但 `css/app-bundle-*.css` 是仓外生成的串联合并产物（生成器不在仓库）`[推断]` | 无构建、无打包 |
| 启动链 | `boot.js`(诊断) → `main.js`(module) → `bootLegacy.js`(nomodule) | 同结构 | 同结构；`main.js` 596 行，`main.js:491-560` 启动链（等字体+连接+语言后 `render()`，双 rAF 后向 Android 壳报 painted） |
| 类型检查 | `tsc --checkJs` 只覆盖 `shared/` + 4 个 server/sim 文件，**public/js 不在内** | 无 tsconfig、无 lint、无 CI | `npm run ci` 9 步（setup/test/smoke/guards/lint/imports/isolation/overlays/typecheck） |
| 测试 | `test/` 1,400 文件（ui 338 / render 167 / sim 155 / e2e 129 / 44 个 `.browser.test.js`） | **5 个测试文件（<15 KB）**：puppeteer + 本机 Chrome，只断言"7 个主题标题页能打开"+"战斗模块能加载" | `test/` 1,414 文件（ui 294 / match 260 / sim 145 / render 137 / plugins 53 / e2e 47），**143 个浏览器 E2E** |

**结论**：工程化强度是 C 的最大优势（B 近乎裸奔，A 有完整的文档与测试文化但前端没进类型检查）。但 C 的"无构建 + 3 MB CSS 全量阻塞"和 A 一样存在首屏预算问题（B 用 `app-bundle` 也没解决本质）。

---

## 4. UI 框架与组件模型

三边**同源**：都用 Preact + htm 标签模板，都不在 JSX 上加构建。差异不在框架层，而在**组件层的组织与复用度**：

- **A**：`public/js/ui/components.js` 单文件导出设计系统组件（Icon / Button / Panel / MicroLabel / HexBadge / TierChip / BondDisc / SevenSeg / Countdown / Modal / confirmDialog / Tooltip / ProgressBar / Tabs / Spinner / AvatarFrame / PhaseBanner / ResultDialog / TextField / DialogHost…），`html` 绑定 htm 后从这一个模块取用；`public/js/ui/` 下另有 167 文件的模块群（shop 21 文件、gameLogic 18 文件、prefab 9 文件…）。
- **B**：同样的组件集，但**被复制进了主题目录**：`initial/` 与 `closure/` 是整套源码拷贝（各约 40 个 JS 文件），`lime/acid/yxss/zsxj` 是单文件皮肤（`lime.css` 412.9 KB / 224 个变量）`[实测]` `tmp/group-lines.mjs` + agent B 报告。
- **C**：组件集保留在 `public/js/ui/components.js`，另有 `public/js/ui/duelx/`（13 文件 2,885 行）等玩法专属模块；同时新增"经典界面 / iso-skin"双轨（`public/css/iso-skin/` 10 文件 872 KB 与 `public/css/screens/` 1.5 MB 并存，`settings.classicUi` 26 处引用可退回）。

**三边共有的 UI 纪律**（值得作为"我们的设计规范已达标"的证据）：组件样式集中在 `css/components.css`；尺寸用 rem（1rem = 1920×1080 下的 100 设计像素）；面板近黑绿灰 + 1px 线 + 薄荷绿强调 + 切角；动效 150–250 ms `[推断，来自 A 的 components.js 头注释] C 的同文件头注释同源`。

---

## 5. 屏幕、路由与状态

| | A | B | C |
| --- | --- | --- | --- |
| 屏幕模型 | store 派生 title/lobby/room/game 四态（`js/store.js:120-127`） | 同构 | store 派生四态（`public/js/store.js:162-170`） |
| URL 路由 | 无；深链仅 `?room=` `?lang=` | 无 | 无；深链仅 `?room=CODE` |
| 屏幕文件 | `js/screens/` 顶层 19 + `game/` 5，`screens/game.js` 2,311 行 | `js/screens/` 27 | `public/js/screens/` 27 |
| 状态管理 | 单只读可观察 store（get/set/patch/subscribe）+ `useStore(selector)` | 同构 | 同构（`public/js/store.js` 头注释："framework-agnostic (get/set/subscribe); `useStore(selector)` binds it to Preact"） |

三方都**没有 URL 路由**，都靠单 store 派生四态。这是共同的历史包袱，也是共同的可改进点（深链只有房间码，刷新会丢上下文）。

---

## 6. 设计系统：令牌 / 主题 / 字体

### 6.1 令牌

三边的**基础调色板是同一套**：`--bg-0..4`、`--bg-glass`、`--line/-2/-3`、`--mint-500/400/600/glow/700/800/900` + `--mint-a10/a20/a35`、`--gold/#ffc600`、`--gold-2`、`--gold-a20` `[实测]` `tmp/fe-tokens.mjs`（扫描 A `theme.css+components.css+ui-theme.css`、B `app-bundle-01eaf7c*.css+initial/official-pages.css`、C `theme.css+components.css+iso-skin/official-pages.css`）。

- A：全树 305 个 `--x` 定义，其中根令牌 **143**（theme 78 + components 74 + ui-theme 1 + devices 5）`[实测，子审计 A 的脚本统计，口径含各屏局部定义]`。
- B：**定义 766 / 引用 748**，其中 **122 个"引用但 CSS 未定义"**（运行时由 JS 注入）`[实测，子审计 B 的脚本统计]`。
- C：`css/theme.css` 439 行 / **93 个变量**，分层 surfaces/accents/text/difficulty/tier/motion/layers；比 A 的 143 少，因为 A 把组件级令牌也算进去了 `[推断：口径差异，非设计倒退]`。C 额外有 `--inf-300..600`（紫色系，对应湮灭/超限语义）`[实测]`。

### 6.2 主题机制（这是三方分歧最大的地方）

| | A | B | C |
| --- | --- | --- | --- |
| 主题形态 | 用户主题走浏览器 **IndexedDB**（`js/uiTheme.js`），官方主题走 `ui/ownUi.js` 槽位；`public/` 内**没有** themes 目录 | **7 套 profile**（initial/closure/lime/acid/yxss/zsxj），靠 manifest 改写 importmap + 换 CSS + 覆盖 JS 模块映射 | `public/css/iso-skin/`（移植 B 的 initial 皮肤并演进）+ `shared/uiTheme.js` 主题包校验器（`THEME_LIMITS`）+ `docs/THEME-GUIDE.md` 包作者指南 |
| 用户可换肤 | 有（IndexedDB 本地主题） | 有（profile 选择） | 有（主题包 + iso-skin/经典双轨） |
| 代价 | 主题与代码解耦最干净 | **同一份 UI 源码被物理复制多遍**，改一处要同步多处 | 双轨并存，靠"后 link 者赢"+"`:where(.gm[data-ui="iso"])` 零特异性锚定" |

### 6.3 字体

- A：Google Fonts 异步（Noto Sans SC / Oxanium / Rajdhani）+ 自托管 Bender/Novecento；`--font-display/--font-num/--font-cjk` 三档。
- B：`SP PingFang SC` 直接出现在 38 处 font-family（无本地 Ark 字体时的回退），另有 ArkWide / ArkBender / ArkCN / SP Lonetrail。
- C：ArkWide(5) / ArkCN(4) / ArkBender(3) / ArkOpenSans(2) + `--font-display/--font-num/--font-cjk` 三档；`public/fonts/`、`public/fonts-ark/` 自托管 `[实测]`。

---

## 7. 战斗渲染

| | A | B | C |
| --- | --- | --- | --- |
| 2D 表现层 | PixiJS 7 + pixi-spine（单位/血条/高亮） | PixiJS 7 + pixi-spine | PixiJS 7 + pixi-spine |
| 棋盘底板 | three.js（自有 canvas 垫底，`render/board3d/` 7 文件） | three.js（`board3d/` 8 文件） | three.js（`render/board3d/` 7 文件） |
| 特效 | 自写 WebGL VFX（`render/vfx/` 37 文件 / 16,433 行） | **三份** `vfx/`（render 42 / render14-r3 42 / render-guicheng 45 文件，各约 18.6k 行） | `render/vfx/` 35 文件 / 12,586 行 + **自研 WebGL2 官方特效层**；`js/render/themes/` 55 文件 / 21,353 行 |
| 渲染器副本数 | 1 套（`js/render/` 99 文件 / 37,298 行） | **3 套整目录拷贝**，逐字节比对：`render14-r3` 与 `render` 91 个同名文件里 56 个已分叉；`guicheng` 87 个里 58 个分叉并多 21 文件 | `render/` 152 文件 / 52,082 行；`js/render-guicheng/` 88 文件**全是 `export *` 转接壳**，真身在 `js/render/themes/regulation/app.js`（170 KB），与 `render/app.js`（152 KB）疑似重复，重复量**未实测** |
| sim 耦合 | 浏览器 `/sim/` 动态 import **服务端同一份引擎**（`server/sim/` 383 文件，无副本） | 引擎在仓根 `guicheng-engine/`，浏览器侧靠 `public/client-shared/`（51 文件）镜像 `shared/` | 浏览器从 `public/sim/`（420 文件）import；`public/sim` 与 `server/sim` **419 个同名里 418 个逐字节相同**（副本），由 `tools/sync-static-web.mjs:51` 同步 |

C 侧 `js/render-guicheng/app.js` 实测就是一行 `export * from '../render/themes/regulation/app.js';` `[实测]`——说明 C 已经用"目录化 + 转接"的方式把 B 的"整目录拷贝"改成了"单一真身 + 命名别名"，方向是对的。

---

## 8. 网络与协议

- **A**：`ws(s)://host/ws`；退避 base 500 ms ×2、max 10 s、jitter 0.2；ping 4 s；`DEAD_AFTER` 15 s；请求超时 8 s；收到 4001（顶替）立即停重连；另有**可选 WebRTC P2P 扇出**（`?p2p=off` 可关，WS 仍是权威）。
- **B**：单连接 JSON 帧；协议目录 `public/client-shared/protocol.js` 796 行，C2S 87 项 / S2C 36 项。
- **C**：`public/js/net.js`；隐藏信息按房间在客户端渲染（观战/对手卡牌不进引擎）——这一点与用户"决斗由本人决策、不接受 AI 代打"的既定口径一致。

**C 的隐藏信息口径优于 A/B**：A/B 的联机隐藏信息在服务端结算后下发，C 把"房间内可见/不可见"直接落在客户端渲染层。

---

## 9. i18n

| | A | B | C |
| --- | --- | --- | --- |
| 语言包 | en/ja/ko/zh-TW，各 ~2,873 键；**中文原文即 msgid** | en/ja/ko/zh-TW，各 ~2,375 键；**没有 zh-CN.json**（中文作 msgid） | en/ja/ko/zh-TW，各 ~3,450–3,462 键 |
| 机制 | pack 驱动：`/packs/index.json` + `/i18n/<code>.json` + `data/i18n` 覆盖层；缺字→回落链下一个语言 | 同为 pack/覆盖思路 | 同源 + 中文回退链 `pack→base→fallback→中文` |
| 规范文档 | 有（`docs/I18N.md`） | **未随仓库发布**（仓里只有 `docs/modules-20261206.md`，34 行） | 有（`docs/I18N.md`，33.7 KB）+ `tools/i18n.mjs check --all --strict` 门禁 |

C 的 i18n 门禁与文档完整度是三方里最强的；B 的语言包比 C 少约 1,075 键。

---

## 10. 移动端与适配

三边共享同一套底子：`viewport-fit=cover` + `user-scalable=no` + 横屏提示块（`.rotate-hint`）+ manifest `orientation: landscape-primary`；安全区用 `env(safe-area-inset-*)`（A 只在 4 个文件用到）；能力探测用 `sp-touch/sp-coarse/sp-fs/sp-standalone` 类而不是 UA 嗅探；触屏 44px 透明命中区。

差异在**壳**：

- A：纯浏览器 + PWA（`manifest.json` + `sw.js`）。
- B：纯浏览器 + PWA，但 `public/vendor/` 与 `public/sw.js` **都不在仓库**（vendor 由 `tools/vendor.mjs` 从 node_modules 拷；`sw.js` 被 `assetCache.js`/`pwa.js` 引用却缺失）→ 不 `npm ci` 直接开仓，importmap 与离线兜底全断 `[实测]`。
- C：Android 是 **WebView + 进程内 Node（libnode.so / JNA）混合原生壳**，不是纯 WebView（`docs/ANDROID.md:1-30`）；`public/sw.js` 仅 1,684 B 且只缓存玩家导入的素材；`public/js/resources/` 14 文件做预下载 + 镜像分流（`resource-routing.json` 香港节点 0.5 比例）。

---

## 11. 资源、性能与体积治理

- **素材策略差异巨大**：B 明确"不提供素材，1.74 GB / 64,810 文件另发包，无素材时全场占位/404（README:61 明说）"；C 自带 `public/assets/`（4.4 GB 级本地素材 + `public/patch.zip` 200,389,597 B）并有 `assetDownload.js` / `assetPack.js` / `resource-routing.json`；A 走 pack + 资源索引。
- **B 的镜像地址已被上游置空**：`js/resources/routing.js` 的香港镜像地址是 `https://disabled.invalid` `[实测]`。
- **首屏体积门禁：三方都没有。** C 的 `index.html` 引 40 个 stylesheet link + 4 modulepreload + 2 prefetch（pixi 约 800 KB），CSS 合计 3,083 KB；A 的 28 个本地 CSS 全量阻塞加载 1,094 KB（其中 `css/screens` 占 85%）`[实测]`。C 文档里查不到首屏/冷启动预算表。

---

## 12. 风险清单（各自最脆的地方）

**B（isomerpoi）**
1. 同一逻辑存在最多 4 处物理副本：渲染器 3 份 + 主题目录里 initial/closure 再抄一份 UI/屏幕源码 + `public/client-shared/` 是根 `shared/` 的手工镜像。**全库无任何生成/校验脚本**（`server/`、`tools/` grep `client-shared` 零命中）`[实测]` → 同一处修复要在最多 4 个地方同步。
2. 工程化近乎为零：5 个测试文件、无 lint、无 tsconfig、无 CI、无 golden、无 E2E。
3. 缺 `public/vendor/` 与 `public/sw.js`，不装依赖不能跑；素材另发且无素材时全占位。
4. `css/app-bundle-*.css` 生成器不在仓库，构建不可复现 `[推断]`。

**A（原始上游）**
1. 首屏 CSS 零拆分（1.09 MB 全量阻塞）。
2. 无 URL 路由（深链仅 `?room=`/`?lang=`）。
3. `public/js` 不在类型检查范围内。
4. 主题靠 IndexedDB/槽位，与官方皮肤资源分离，用户换肤路径不统一。

**C（本项目）**
1. **双轨并存脆弱**：`css/iso-skin/` 872 KB 与 `css/screens/` 1.5 MB 并存，靠"后 link 者赢"的顺序 + `:where(.gm[data-ui="iso"])` 零特异性锚定，`index.html` 里已写满裁决注释——顺序一改就回归。
2. **引擎副本**：`public/sim` 420 文件 vs `server/sim` 422 文件（419 同名中 418 相同），靠 `tools/sync-static-web.mjs` 同步；**没有测试在守这个不变量**（`test/` grep `public/sim` 零命中）`[实测]`。
3. **疑似渲染器重复**：`render/themes/regulation/app.js`（170 KB）与 `render/app.js`（152 KB）重复度未实测；`render-guicheng/` 88 文件是转接壳（方向对，但真身是否该独立需要判定）。
4. 无首屏体积/冷启动预算门禁；CSS 3 MB 全量阻塞。
5. 素材在库内（4.4 GB），仓库体积与分发的压力由维护者独担。

---

## 13. 对我方的建议

### P0（近期、低风险、直接减小我方脆弱面）

1. **给 `public/sim` 副本加一条 CI 断言**：`tools/sync-static-web.mjs` 跑完后断言 `public/sim` 与 `server/sim` 的 419 个同名文件逐字节一致（当前 418/419 一致，已经有 1 个漂移，值得先看一眼）。这是 B 踩过的"手工镜像无校验"坑，我方只要加一条测试就躲开。
2. **把 iso-skin / 经典双轨的"顺序依赖"改成"显式开关依赖"**：给 iso 皮肤一个统一的 `data-ui` 作用域根 + 层叠顺序表（或把 iso 皮肤打包成主题包走 `shared/uiTheme.js` 的 `THEME_LIMITS`），消除"后 link 者赢"。这条同时解决 C 与 B 的共同问题——两边都靠复制/顺序维持皮肤。
3. **加首屏预算门禁**：`index.html` 的 stylesheet 数量与 CSS 字节上限（例如 ≤ 40 张 / ≤ 1.2 MB），超限即失败。A 和 B 都没有这道闸，我方有条件领先。

### P1（结构性，抄 A 和 B 各一块）

4. **抄 B 的"主题 profile + manifest 改写 importmap"**：B 的 7 套主题证明"换肤 = 换 CSS + 换 JS 模块映射"是可行的产品形态；我方 `css/iso-skin/` 已是同源实现，可以顺势把它正规化成 profile（`docs/THEME-GUIDE.md` 已有包作者指南的骨架）。
5. **抄 A 的"用户主题落 IndexedDB + 官方皮肤走槽位"**：A 把用户自制主题与官方皮肤彻底分开，天然避免"用户主题污染官方素材"，也让我方的 `THEME_LIMITS` 校验有明确归属。
6. **抄 A 的 `dev/` 工具带**：`public/dev/` 的 `battle-perf.html`、`fx-viewer.html`、`prefab-lab.html`、`game-mock.html`、`uikit.html` 是把调试面从主包里剥离的成熟做法；我方 `public/dev/` 只有 4 个 simcheck 文件，工具带可以补齐并让 E2E 复用同一套 mock。
7. **抄 A 的 `/sim/` 直供思路**：A 浏览器直接 import 服务端 `server/sim/`（零副本）。我方已有 `sync-static-web.mjs`，可以评估把"静态托管场景"下的副本降级为**构建产物**（而不是入库文件），从源头消除副本漂移。

### P2（观察项，暂不动）

8. **不要抄 B 的"多份物理拷贝"**：B 的 3 套渲染器 + 主题内再抄 UI，是它最大的债。我方 `render-guicheng/` 转接壳 + `render/themes/` 目录化的做法更正确，但需要一次重复度测量来确认 `themes/regulation` 与 `render/` 是否值得继续分家。
9. **不要抄 B 的"零工程化"**：B 的 5 个测试文件、无 CI，在联机服务端这种多人场景下风险极高。我方的 1,414 测试 + 143 E2E + golden 是核心资产，要守住。
10. **A 的 WebRTC P2P 扇出（WS 仍权威）**值得在联机延迟成为用户痛点时再评估，现在不动。

### 一句话行动建议

**我方当前的定位很清楚：工程化与文档最强（B 只能抄功能广度，抄不了质量），视觉层已经是 B 的皮肤再叠加 A 的令牌体系，真正要补的是"双轨收口 + 副本有门禁 + 首屏有预算"这三件工程事。**

---

## 14. 复现方法

```powershell
# 1) 取三方样本
git archive --format=tar -o tmp/upstream-cmp/orig-public/public.tar upstream/master public
tar -xf tmp/upstream-cmp/orig-public/public.tar -C tmp/upstream-cmp/orig-public
git clone --depth 1 https://github.com/isomerpoi/Stronghold-Protocol-Server.git tmp/upstream-cmp/sp-server

# 2) 规模 / 血缘 / 令牌 / 模板口径
node tmp/fe-stats.mjs   tmp/upstream-cmp/orig-public/public   "A"
node tmp/fe-stats.mjs   tmp/upstream-cmp/sp-server/public     "B"
node tmp/fe-stats.mjs   public                                "C"
node tmp/fe-overlap.mjs
node tmp/fe-diff-common.mjs
node tmp/fe-tokens.mjs
node tmp/final-numbers.mjs
node tmp/tpl-usage.mjs
```

三份子审计的完整证据（每条论断带 `[实测]/[推断]` 与文件行号）留在 `tmp/upstream-cmp/report-A-orig.md`、`report-B-iso.md`、`report-C-mine.md`。
