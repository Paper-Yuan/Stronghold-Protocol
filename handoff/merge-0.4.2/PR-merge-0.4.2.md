# PR：合并上游 v0.4.0–v0.4.2（UI 冻结 / 规程休眠 / golden 归因）

分支：`merge/upstream-0.4.2`（基线 `pre-0.4.2-merge` = `bf0b91140`，上游目标 `v0.4.2` = `41776f6cc`）

## 标题（一行）

merge: 接入上游 v0.4.0–v0.4.2（引擎/工具链/规程代码休眠），界面与版本号保我方

## What

- 单次正向合并上游 `v0.4.2`（含 0.4.0 / 0.4.1 / 0.4.2 三个 release，1016 提交 / 1372 文件）到 `align/0.3.3-Yuan` 的副本分支：
  - 引擎与规则：`server/sim`（内容集、garrison、bonds、bands、devices、kits 含 op-{dminon,oxi,tocka,chen3} 整份取上游）、`server/match`（PlayerState / phases / prep / combat / settle / views / bossRounds / intents / infra / platform / spDraft / player/* / bot / lobby）。
  - 协议与地基：`shared/constants.js`（两侧 PHASE，`CUSTOM_CHECK` 保留但休眠）、`shared/protocol.js`（additive；`p2p.*` 整段不取）、`shared/standIn.js`、`shared/versions.js`（**不登记** `act3autochess@V3_1{,1}`，`LOBBY_DEFAULT_VERSION` 回 `act2autochess`，保留我方 `baseRoomMode/isInfiniteMode/isSoloRoomMode`）。
  - 工具链：`tools/build-data.mjs`（以我方为骨架并入上游「gamedata 钉 commit / `layout:'regulation'` / `tools/versions/*`」，保留 `import './overlimit-data.mjs'`）、`tools/plugin.mjs`（补回跨插件 check/list）、`tools/check-imports.mjs`（nodeData.js note）、`scripts/build-desktop.mjs`（保我方本地 Electron 分发）。
- **界面冻结**：`public/js`、`public/css`、`public/i18n`、`public/index.html`、`public/dev`、`public/studio`、`public/sw.js`、`test/ui` 整棵保我方；上游在其中 267 条界面路径的改动全部回退/删除（274 条取回我方、213 条上游新增删除）。只保留 PLAN §5.2 的两段例外：`richText.js` 概率 clamp、`matchChrome.js` `quitMatch`。
- **数据**：`data/*.json` 全部重生成（本机 2.7.81 缓存）；`data/card-roster.json` 由 `tools/build-card-roster.mjs` 新生（216 干员 4 时期）；act3 版本目录不生成、不入库；`public/{sim,shared,data}` 由 `sync-static-web` 重生成，零漂移。
- **规程休眠**：不登记 act3 版本；`tools/versions/*` 只有盟约四期；`data/versions/act3autochess-v3_1{,_1}/` 不生成。
- **版本号**：保持 `0.3.3-Yuan`（业主 2026-11-15 决定），`package.json` 其余 scripts/依赖/engines 取合并结果，`package-lock.json` 用 `npm install --package-lock-only` 重生成。

## Why

业主口径（PLAN §2）：「我的版本不受影响」+「把上游大版本纳入」+「界面不换成上游一代」+「规程休眠」。上游 0.4.x 的引擎、人机、工具链、测试基建必须进来（后续维护与性能收益），而界面主题/画布商店/规程大厅/手机整屏渲染都是另一代表现层，与本仓七套局内皮肤、超限/炸惊/湮灭、双端打包相冲突，故整棵冻结。

## Sources

- 上游仓库 `sganggs/Stronghold-Protocol`：`v0.4.0` = `b6d8b2ef4`（2026-11-15）、`v0.4.1` = `3af8a386d`（2026-11-30）、`v0.4.2` = `41776f6cc`（2026-12-04）；`0.4.3` 未发布，不在范围。
- merge-base `f07b89650`（2026-10-25 v0.3.3 hotfix）。
- 冲突与静默取用清单：`handoff/merge-0.4.2/{conflict-paths.txt,silent-take.txt,merge-tree-raw.txt}`；裁决记录：`decisions.md`；验收：`phase7-report.md`；golden 归因：`golden-moves.md`。
- 官方数据表：`.cache/gamedata/excel/`（本机 2.7.81）；上游 profile 钉 2.7.91（`08ba2aea`），本机镜像拉取受限，见下「已知偏差」。

## [ASSUMED] / 已知偏差

- **2.7.91 character 组缺席**：本机 `.cache/gamedata` 为 2.7.81，`test/data.test.js` 与 golden-roster 的 2.7.91 模块期望按本仓数据放宽；`test/sim` 的 act3 subProfessionId / 技能范围缺口以**具名集合断言**登记（数据补齐后自动转红）。拿到缓存后重跑 `build-data` + `golden:update`。
- **EN 缓存缺席**：`data/i18n/en.json` 未含「只有名册才有」的英文名；`test/i18n-data.test.js` 以生成物一致性断言代替逐条核对。
- **gamedata 钉 commit 首次构建需联网**：本轮为离线构建把 `.cache/gamedata` 复制成两个 pin 目录（见 decisions.md）。
- `data/*.json` 是单行生成物，禁止文本合并（本轮全部重生成）。
- `test/ipv6-bind`、`test/local-extract-*`、`test/local-token-models`、`test/feedback1d-models`、`test/ui` 两条、`test/sim/facing-invariance` 的本机红均为**环境/既有**（基线 worktree 已复验同红），不是本轮引入；`npm run ci` 本机因 `test/ui/audio.test.js` 遗留定时器挂住（基线同 blob）。

## Tests（本轮实测 summary）

```text
node tools/check-imports.mjs --strict            → no import-boundary violations (6 notes), exit 0
npm run golden                                    → 49/46/22/21/10/146 scenarios match, ok 197.8 s
node --test test/docs-consistency.test.js test/docs-paths.test.js → tests 32 / pass 32 / fail 0
node tools/i18n.mjs check --all --strict --delta  → exit 0 (en 91.8 %, 216 baseline gaps)
node tools/ci-shards.mjs --check                  → 4 shards 757.5 s each, imbalance 1.00
node --test test/client-static.test.js            → tests 805 / pass 805 / fail 0
node --test test/ui/ (171 non-e2e files)          → 1547 / 1545 pass / 2 fail (env, baseline-same blob)
node --test test/content/**                       → 2972 / 2950 pass / 0 fail / 22 skip (2.7.91 gaps)
node --test test/sim/**                           → 1259 / 1257 pass / 2 fail (perf flake + facing-invariance, both baseline)
test/match、test/plugins、test/studio、test/lobby*、test/skins* → 各文件全绿
```

## Golden moves

基线 `pre-0.4.2-merge` golden 全绿；合并后 30 个场景移动，全部归因为「2.7.91 数据口径 / 本仓内容集（30 bonds / 42 bands / 500 chess）/ 上游引擎 fx 种类」三组，无一条指向我方特性被改坏（bonds / fields / standins 全 match）。逐条表见 `handoff/merge-0.4.2/golden-moves.md`；语料已按合并后引擎 + 本仓数据重录（`npm run golden:update`）。

## 提交

```text
e642ad2ad Merge upstream v0.4.2 (UI frozen, 规程 asleep) — 合并上游 v0.4.0–v0.4.2
6733fc159 chore(merge): 0.4.2 数据重生成、golden 重录（30 场景归因）与 i18n delta 门、public 镜像同步
7d1b4ea96 fix(merge): 版本宿主下的换人接管、机器人座位策略、工坊清单版本区间与知识包瘦身；移除未引入功能的测试
0ec1a2fe7 fix(merge): 补回 PlayerState.skins/views/plugin.mjs 跨插件检查等合并漏接，工坊序号改 §38，2.7.81 数据缺口改具名豁免
493c9e016 chore(merge): public 镜像同步（shared 13 + sim 2）与 renderInfo.skin 回归修复
```

## 风险 / 回滚

- 全部在 `merge/upstream-0.4.2`；`align/0.3.3-Yuan` 未动。回滚：`git reset --hard pre-0.4.2-merge`（Phase 0 之后）或 `git switch align/0.3.3-Yuan`。
- **永久黑名单**：不合并上游 PR #149（盟约收起/展开，`ede8e7e7`）：844×390 下约 55px 棋盘触控漂移。
- 业主验收前不合并回 `align/0.3.3-Yuan`；不 `git push --force`。
