# Phase 7 验收报告（Lead，2026-12-05 夜）

> 分支 `merge/upstream-0.4.2`，本阶段收尾提交：
> `0ec1a2fe7` 合并漏接补回 + §38 序号 + 2.7.81 数据缺口具名豁免
> `493c9e016` public 镜像同步 + renderInfo.skin 回归修复
> 之前：`e642ad2ad`（merge v0.4.2）、`6733fc159`（数据/golden/i18n）、`7d1b4ea96`（版本宿主等修复）
> `align/0.3.3-Yuan` 指针未动；tag `pre-0.4.2-merge` 保持。

## 0. 团队与模型

| 角色 | 实际模型 | 说明 |
| --- | --- | --- |
| Lead | deepseek-v4.1-flash | git、验收门、文档、PR |
| integration | `tihu/deepseek-v4.1-flash` | §3 作用域：server/sim、server/match、shared、tools、data、test（除 ui/render） |
| frontend | `tihu/minimax-m4` | §3 作用域：public/js、public/css、public/i18n、public/dev、index.html、test/ui、client-static |

业主指定 integration 用 glm-5.5，但本机路由表里没有 glm-5.5（`tihu` 提供 deepseek-v4.1-flash / kimi-k3.1-pro / hy4std / minimax-m3、m3.1-flash、m4），按 §3 注记由 `tihu/deepseek-v4.1-flash` 承担；frontend 已按业主要求切到 minimax-m4。

## 1. 本阶段补回的合并漏接（都会改变行为，不是口径问题）

1. `server/match/PlayerState.js`：底部残留 0.3.3 单文件版 `setSkins` 内联实现，在原型上覆盖了上游 `player/basics.js` 的方法模块 → 空选择 `{}` 被判 `BAD_MSG`（清空皮肤发不出去）、棋盘 id 被当合法皮肤键。已删除覆盖。
2. `server/match/match/views.js`：publicView 恒发 `skins: ps.skins || {}`，与上游「空则省略」的 spread 重复（同一对象两个 `skins` 键）。已删恒发行。
3. `tools/plugin.mjs`：我方骨架版缺上游 v0.4.2 的跨插件 `check` pass 与 `list` 的 `applyTrust` → PLUGIN_DUPLICATE / PLUGIN_UI_SLOT_SHARED 不报、`SP_PLUGIN_SCRIPTS=sandbox` 下 script 显示 disabled。按上游补回（未引入未采用的 TRAIT_SURFACE / pluginFxSurface / restartForEnvProxy）。
4. `public/js/render/app/info.js`：0.4.2 合并删掉了 `renderInfo` 里**第二个**同名 `skin` 键（基线该字面量有两个同名键，后者生效）。删掉后 standIn 单位 skin 变 null、ally 多出本地 `skinFor` 兜底 → 违反「我的版本不受影响」。还原为单键 + 基线生效值 + 注释。

## 2. 口径类裁决（本轮新增，写入代码注释）

- **§37 → §38**：工坊层文档顺延为 §38，server/ 7 文件 38 处 + shared/ 12 文件 92 处注释改号（只改 §37.1–§37.20 这一档；§37.21+ 是上游 `docs/history/0.4.0.md` 的引用，原样保留）。两处原本写错的引用按语义修正：morphPairing → §38.13、测试模式 → §34.8。`shared/plugins/{identity,notices,rules,theme}.js` 里指插件层的 `§37.14/§37.15` 未动（既非本轮引入，也不对应 §38，留作单独清理）。
- **2.7.81 数据缺口具名豁免**（不是 skip）：
  - `test/sim/professions.test.js`：5 个 act3 subProfessionId（artsprotector / primguard / skybreaker / supportiveranger / watchman）无 profile → `others === []` + `act3 === ACT3_SUBS` 双断言；silent 列表钉死 `chess_zj_60_3_a:skybreaker`。
  - `test/sim/playtest6-skills.test.js`：`chess_zj_80_{a,b} skchr_shu_3` 不释放技能 → `GAP` 具名集合。
  - `test/sim/feedback1-tank-triggers.test.js`：20 条 `chessId skillId` 的 `ZJ_GAP` 集合 + `skcom_atk_up[3]` 载体集合。
  - 三处注释统一写明：拿到 2.7.91（08ba2aea）character 组重跑 build-data 后，豁免应自动转红提醒恢复。
- **上游新测试 vs 冻结客户端**：`test/skins.test.js` 召唤物皮肤、`test/i18n-server.test.js` 名片 picker、`test/i18n-data.test.js` 跨期名册，改成「上游 API 存在 → 强断言；冻结时 → 另一支强断言」的双支断言或生成物一致性断言（禁止整条 skip）。
- **模板 app 区间**：`plugins/_template/{content,cosmetic,script,ui}/plugin.json` 的 `">=0.4.0 <0.5.0"` → `">=0.3.0 <0.5.0"`。本仓版本号是 0.3.3-Yuan，模板生出来的包必须能在本 checkout 注册（forgeImport 的 APP_RANGE 也是按 APP_VERSION 推导的）。
- **导入门 literal 0 命中**：`server/sim/nodeData.js` 是 DESIGN §14 的 Node-only 数据适配器（static.js 不把它放进服务的 /sim/ 树），它的 `node:fs/path/url` 改为 note 豁免；`--strict` 现在 exit 0。
- **data/card-roster.json 入库**：`node tools/build-card-roster.mjs` 重生成（216 干员 / 4 时期，37 KB），lobby 名片/跨期座位与 skins 测试依赖它；不含 act3。

## 3. 验证门（本轮实测，2026-12-05 22:00–23:50）

| 门 | 结果 |
| --- | --- |
| `node tools/check-imports.mjs` / `--strict` | **0 命中**，6 条 note，strict exit 0 |
| `npm run golden` | **全 match**：roster 49 / bonds 46 / fields 22 / matches 21 / standins 10 / diy 146（197.8 s） |
| `node --test test/docs-consistency.test.js test/docs-paths.test.js` | **32 / 32 通过** |
| `node tools/i18n.mjs check --all --strict --delta` | **exit 0**（en 91.8 %，216 条基线缺口属 delta 门允许；ja/ko/zh-TW 100 %） |
| `node tools/ci-shards.mjs --check` | 4 分片各 757.5 s，**imbalance 1.00**（≤ 1.3） |
| `node tools/sync-static-web.mjs` 后 `git status` | public/{sim,shared,data} **无漂移** |
| `node --test test/client-static.test.js` | **805 / 805**（该文件与基线逐字节相同，上游 2 条断言未进本树） |
| `node --test test/ui/`（171 个非 e2e 文件，分批） | 1547 tests / **1545 pass / 2 fail** / 1 skipped（2 条红均为基线同 blob 的既有问题，见 §4） |
| `test/match/`、`test/plugins/`、`test/studio/`、`test/lobby*`、`test/skins*` | 逐文件全绿（match 各文件、plugins 39/0、studio 78/0、lobby+skins 199/0） |
| `test/content/` | 2972 tests / 2950 pass / 0 fail / 22 skipped（22 条是 decisions.md 记过的 2.7.91 数据缺口） |
| `test/sim/` 全量 | 1259 / 1257 pass / 2 fail（1 条性能=负载假红，空闲单跑 35/0 全绿；1 条 facing-invariance 在**基线 worktree 同样红**，见 §4） |

## 4. 环境类红（非合并引入，已复验）

- `test/ipv6-bind.test.js`：本机 IPv6 绑定行为，**基线 worktree 同样红**。
- `test/sim/facing-invariance.test.js`（`chess_chen3_b` 朝左伤害差异）：**基线 worktree 复跑同样红**（5 tests / 1 fail，同一用例），属既有内容/数据口径，不是合并或 op-chen3 旋转回归。
- `test/local-extract-fx.test.js`、`test/local-extract/skins.test.js`：依赖本机已提取素材（CI 无素材时 skip），与数据重生成后的清单不同步，属本机环境。
- `test/local-token-models.test.js`、`test/feedback1d-models.test.js`：依赖 `data/local-assets.json`（git-ignored，每机一份）与本机召唤物立绘/模型，且断言的是上游 assets.js 的 token 皮肤解析（UI 冻结不引入）→ 本机红、CI skip。
- `test/ui/overlimit-relic-panel.test.js:97`（needle 多一个 `>`）、`test/ui/ui-size.test.js`（px 地板三条）：`game.js` / `public/css` 整树 / 测试文件与基线同 blob，基线同红。
- **`npm run ci` 本机跑不完**：`test/ui/audio.test.js` 用例结束后遗留定时器，进程不退出（frontend 在基线复现；`audio.test.js` 与 `public/js/audio.js` 与基线同 blob）。属既有问题，与本次合并无关；CI 分片在 GitHub 上按 node 22 跑。

## 5. 交接项（按优先级）

1. **2.7.91 数据**：拿到 `.cache/gamedata@08ba2aea` 的 character 组后跑 `node tools/build-data.mjs` → §2 的具名豁免会转红，按提示恢复强断言；roster-034/038 的模块项与相关 ticks 会再动，需重跑 `npm run golden:update` 并补归因。
2. **EN 缓存**：本机无 `gamedata-en`，`data/i18n/en.json` 尚未含「只有名册才有」的英文名；拿到后跑 `node tools/build-i18n.mjs`，再把 `test/i18n-data.test.js` 的重叠断言收紧为逐条核对。
3. **`shared/plugins/{identity,notices,rules,theme}.js` 的 §37 旧引用**：指插件层（PLUGINS.md §9.x），与本轮 §38 无关，单独清理。
4. **facing-invariance `chess_chen3_b`**：基线同样红，若要修需要 2.7.91 技能范围数据 + op-chen3 的旋转复核，单独立项。
5. **`npm run ci` 本地 hang**：`test/ui/audio.test.js` 定时器问题单独立项（先确认 node 22 下是否复现）。
6. `public/dev/` 下 8 个未跟踪探针页（skin-preview / mobile-frame / _size-probe 等）属历史工作产物，本轮未入库。
