# 规程·下半（act3autochess@V3_1_1）接入报告（方案 C）

> 分支 `feature/regulation-connect`（基于合并分支 `merge/upstream-0.4.2` 的 `2d47183c9`）
> 提交：`216ec4c4c` 数据与服务端 · `f55cedf66` 我方界面与文档
> 业主裁决：2026-12-06「选 C：规程完整接入，界面用我方设计语言」

## 1. 做了什么

### 数据（服务端事实）
- `node tools/build-data.mjs --version act3autochess@V3_1_1 --offline`（pin `9a712102` = Kengxxiao 2026-12-02，CN 2.8.01）→ `data/versions/act3autochess-v3_1_1/`：18 个 JSON、6.4 MB；chess 312 / visible 142（= profile expect）/ bonds 26 / bands 61 / errors 0。
- `data/card-roster.json` 重生成：216 → 253 干员、4 → 5 时期，**零删除**（167 条既有干员的 periods 变长）。
- `test/golden/act3autochess-v3_1_1/` 6 个语料文件（roster 62 / bonds 52 / fields 34 / matches 14 / standins 12 / diy 87）。
- **盟约四期数据逐字节不变**：`git diff --stat HEAD -- data/` 只有 card-roster；93 个既有 data 文件 sha256 全部相同。
- `tools/build-data.mjs` 新增 `OURS_PLAY_SETS = PROFILE.layout !== 'regulation'`：规程构建不并入我方湮灭 / 炸惊模式与超限装备 / inf 覆盖块（「超限只在盟约四期」口径）；盟约构建路径不变（默认版本离线重建与 HEAD 逐字节相同）。

### 版本与服务端
- `shared/versions.js` 登记 `act3autochess@V3_1_1`（family `regulation`，roomModes solo/coop，dir `versions/act3autochess-v3_1_1/`）；`LOBBY_DEFAULT_VERSION` 仍 `act2autochess`（我方大厅行为不变）。
- `server/lobby.js` `offered()`：`regulation` + `solo_infinite/coop_infinite` → `[]`（create / setDifficulty / ladderMode 三路覆盖）。
- 补回合并漏接：`server/sim/content/kits/ops/op-morphs.js`（莫菲丝，v0.4.2 `c8cbb3d98`）+ `OPERATOR_KIT_FILES` 清单；`server/sim/content` + `server/match` 对 v0.4.2 全树**零缺失**。
- 下载通道（记入交接）：`gh api repos/<repo>/git/trees/<sha>?recursive=1` 取 blob sha → `git/blobs/<blobsha>` 带 `Accept: application/vnd.github.raw`，用 Node `execFileSync` 捕获字节落盘（PowerShell `>` 会把 JSON 写成 UTF-16 截断）。act3 需要 8 个 excel + `levels/enemydata/enemy_database.json`（16 MB）+ `levels/activities/{act1,act2,act3}autochess/**`（151 个关卡 JSON）。

### 我方界面（不引入上游规程界面代）
- 大厅「游戏版本」：规程卡（`third-late` 周期、规程专用副标题）；「独立模拟」→「规程模式」列表（极速模拟 + 规程等级 1–20；`ProtoFit` 自动 full→brief→names，1280×720 可见 11/21；默认选中规程等级 1）。
- 房间：⚙ 面板「规程模式」行（host 用 `room.setMode { modeId }` 切换）。
- 简报：**核心盟约二选一**（`g.bondGroup`，组启用/置灰）。
- 开局：**选择自编**（`g.diyBring`，每阶 0–2、禁选置灰、空列表 = 本局禁用自选、FIFO 换位）；HUD 读规程字段（回合/HP/bossRound/hiddenRound/spRound/bonds/draft/sp/diyCheck，**不假设 roundMax**）。
- 对局：**指令链**（`g.command` / `g.commandChoice`）——本局信息抽屉里的指令入口（8 种状态：usable/target/cooldown/exhausted/funds/locked/specialRecruit/passive）、选择指令浮层、目标选择器（棋子/商店格/地块，只按服务端 `targets` 白名单；ESC 退出、再点取消）；装备区按既有渲染（无缺口）。
- 全部复用既有 `public/css` token 与组件（`.pcard`/`.brief*`/`.uthumb`/`BondDisc`/`Modal`…），没有新设计，没有上游 prefab/主题/画布商店代码。
- i18n：规程 12+ 条、指令链 16+ 条 msgid，四语补齐；`check --all --strict --delta` exit 0。

## 2. 验证（实测）

| 门 | 结果 |
| --- | --- |
| `check-imports --strict` | 0 命中 |
| `i18n --delta` | exit 0（2694 msgid，ja/ko/zh-TW 100%） |
| docs（consistency + paths） | 32 / 32 |
| `npm run golden`（盟约） | 294 场景零位移（182 s） |
| `ci-shards --check` | imbalance 1.00（4 × 757.7 s） |
| `test/versions-keying` | 54 / 0（:322 转绿；`diy.kitted` 69→71 已归因：op-morphs +1、`DIY_POOL_EXTRA` 带 kit 的 +1） |
| `test/data*` | 64 / 0（6 skip = act1/act2 pin 缓存既有缺口） |
| 受影响 20 文件合并跑 | 279 tests / 273 pass / 0 fail / 6 skip |
| `test/ui/`（172 非 e2e，排除 audio） | 1575 / 1572 pass / 2 fail（2 条基线同红：overlimit-relic-panel、ui-size） |
| 规程单人真机流程 | INFO_CHECK（bondChoice 4/4、bannedChess 71）→ BAND_DRAFT → CUSTOM_CHECK（diyBring=[] 确认）→ PREP → COMBAT → RESULT |
| 指令链真机 | `band_survive` ACTIVE：选择目标 → `g.command {effectId:'aceffect_band_101', target:{uid:1}}` → 服务端 ok，usesLeft 1→0、reason exhausted |

## 3. 遗留（已记录，不阻塞）

1. **act3 素材声明缺口**：`data/assets.json` 没有 act3 的 chars/enemies/tokens 声明（本机无官方美术索引，`fetch-assets` 不能离线产出）。version-assets 与 assets 测试用具名缺口断言（声明补齐后转红提醒恢复）。补法：拿到官方美术索引 → `fetch-assets` + 本机 local-extract → 恢复强断言。`data/assets.json` 本轮未动。
2. **V3_1（第三期上半）未登记**：pin `6f63c14e` 的 8 个表已在缓存，等后续范围；测试里为「暂未登记」具名说明。
3. **手机档 844×390 / 756×366**：内置浏览器无 CDP 视口 API、popup 被拦，未做实测；建议业主 Android 实机（756×366）验 `RegulationSelect` 与 `CustomCheckScreen` 的溢出/底栏遮挡。
4. **指令目标真机鼠标点选**：合成 pointer 事件进不了渲染器指针层，链路以 `actions.command` 验证；棋盘真点需人工一次复核；SHOP_SLOT / MAP_TILE 两类只有模型 + 单测覆盖。
5. **covenant 无关既有问题**：`test/ui/audio.test.js` 跑完不退出（基线同 blob）使 `node --test test/ui/` 整目录挂住；`overlimit-relic-panel` / `ui-size` 基线同红。
6. `custom-check.css` 4 处硬编码色（P2）与 `.proto` 入场动画只到第 5 卡（P2）。

## 4. 回滚

`git switch merge/upstream-0.4.2`（规程接入全部在 `feature/regulation-connect`）；或 `git reset --hard 2d47183c9`。合并 PR #13 不受影响。
