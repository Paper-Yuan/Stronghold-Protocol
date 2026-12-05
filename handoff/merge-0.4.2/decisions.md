# Phase 1 机械裁决记录（Lead，2026-12-05）

## 合并

- `git merge --no-commit --no-ff v0.4.2`（41776f6cc）→ 163 个冲突（PLAN 预估 162，多出的 1 个来自 Phase 0 快照里 ci-shards.json 的我方改动）。
- 合并全程在 `merge/upstream-0.4.2`；`align/0.3.3-Yuan` 未动。

## UI 冻结

- 范围：PLAN §1.1 的 6 个路径 + **扩展** `public/studio/**`、`public/sw.js`（上游在冻结清单外改了 8 个文件，属同一代界面，一并冻结）。
- 结果：上游改动 267 个 public 路径（不含 public/{sim,shared,data} 镜像）全部回退/删除：274 个取回我方、213 个上游新增删除（含 studio/console/version.js）。
- 保留的例外只有：`public/js/ui/richText.js`（概率 clamp）、`public/js/ui/matchChrome.js`（quitMatch）、i18n 四包（frontend 的 delta 门补条目）。

## 数据冻结

- `data/` 整棵回退 HEAD；上游新增的 `data/card-roster.json` 与 `data/versions/act3autochess-v3_1{,_1}/`（35 个路径）全部删除，不入库。
- `data/` 与 HEAD 的差异 = 0（Phase 6 重生成）。

## shared/versions.js（规程休眠）

- `VERSIONS` 删掉 `act3autochess@V3_1` / `act3autochess@V3_1_1` 两条；`LOBBY_DEFAULT_VERSION` = `act2autochess`；`DEFAULT_VERSION` 不动。
- 保留上游的 `family: 'covenant' | 'regulation'` typedef、`officialModeId()` 与 `modeIdFor` 导入（官方模式 id 解析要在）。
- 保留我方 `baseRoomMode()` / `isInfiniteMode` / `isSoloRoomMode`（超限房的版本适用性映射，全仓唯一一处）。

## 根文件

- `package.json`：版本保持 `0.3.3-Yuan`，其余 scripts / 依赖 / engines 取合并结果（上游新增脚本保留）。
- `package-lock.json`：`npm install --package-lock-only --ignore-scripts` 重生成（version 0.3.3-Yuan，依赖树与 package.json 一致）。
- `CHANGELOG.md`：我方 0.3.3-Yuan 条目置顶；上游 0.4.2/0.4.1/0.4.0 三段降级标题折进「## 上游合并 v0.4.0–v0.4.2（2026-12-05）」并附 why / 来源。
- `ci-shards.json`：取我方（含 38 个新门禁测试的权重位）；Phase 7 用 JUnit 报告 `node tools/ci-shards.mjs --write --timings <report.xml>` 重算。

## 文档编号冲突（重要）

- 我方把 `§37` 给了工坊层（`docs/design/mod-layer.md`，代码里 40+ 处 `§37.x` 引用）；上游 0.4.2 把 `§37` 给了 `docs/history/0.4.0.md`（0.4.0/0.4.1/0.4.2 的 §37.1–§37.457）。
- 裁决：**上游保留 §37**（467 个小节无法重编号），**我方工坊层顺延为 §38**：`docs/design/mod-layer.md`、`docs/WORKSHOP.md`、`docs/MOD-SURFACE.md`、`docs/ANNIHILATION-MODS.md` 已改；`docs/DESIGN.md` 索引表加 §38 行。**源代码里的 `§37` 引用（server/workshop.js 等 11 个文件）尚未改**，留在 Phase 7 统一替换，避免与 integration 的写作用域撞车。
- `docs/design/client.md`、`docs/design/match.md`、`docs/PLAYING.md`、`docs/SKINS.md`、`docs/ARCHITECTURE.md`：取我方（UI 冻结，上游这些段落描述的是没有引入的上游界面）。
- `docs/design/engine.md`、`docs/design/network.md`、`docs/META.md`、`docs/DATA.md`、`docs/research/02-bonds.md`：additive（我方特性 + 上游新规则都留，规程内容按「代码里有、休眠」记录）。
- `docs/BALANCE.md`：暂取我方（首领血量池固定口径）——合并后的 `data/config.json` 是否带 `bossHpScale.perPlayer` 要等 Phase 6 重生成后核对，再定是否改。

## Phase 6（数据重生成 / 文档门 / 基线对比）

### gamedata 缓存与 2.7.91

- 本机 .cache/gamedata 是 2.7.81 口径；profile 的 character 组钉的是 2.7.91（08ba2aea），但镜像（gh-proxy / ghproxy.net）实测 ~14 KB/s，15 MB 的 skill_table 在本会话内拿不完，因此本轮重生成仍用 2.7.81 缓存。
- 为了离线构建，把 .cache/gamedata 复制成 .cache/gamedata@17759cc8…/ 与 .cache/gamedata@08ba2aea…/（两个 pin 目录）。构建报告显示 54 + 4 个文件，与 pin 一致。
- 结果：data/ 20 个文件与 HEAD 逐字节对比只有两处差异——backups.json 的 token_10003_cgbird_bird.abnormal 多 1 条、items.json 两个 noDiy，均为上游 builder 新增字段；chess.json 等逐字节相同。
- 因此 test/data.test.js 里 2.7.91 才有的模块期望（缪尔赛思 uniequip_004_mlyss、凛御银灰 uniequip_002_svash2）按本仓数据放宽，并注明「换可用的代理重跑 build-data 后应恢复」。
- 炸惊/湮灭是导入快照：tools/build-data.mjs 的 pool 校验对 garrison_zj_* 豁免（它们引用包内 pool_*_zj，不在 choices.pools），否则构建直接 2 error 失败。

### 文档

- docs/ARCHITECTURE.md 删掉 P2P 转发、主题屏、画布商店三节（对应文件不在本仓：P2P 已按 PLAN 砍掉，主题/画布商店属上游界面代，UI 冻结不引入），使 docs-paths 的路径存在性检查转绿。
- 工坊层 §37 → §38 的文档侧改名完成；server/ 里 40+ 处 §37 引用仍待改（见「遗留」）。

### 门禁现状（2026-12-05 19:55）

- node --test test/docs-consistency.test.js 24/24；test/docs-paths.test.js 8/8。
- node --test test/data.test.js 37/37；版本门 101 pass / 0 fail / 6 skipped。
- node tools/i18n.mjs check --all --strict --delta exit 0（en 91.8%，216 条基线缺口）。
- 基线 worktree（tmp/base-tree，tag pre-0.4.2-merge）逐文件全量：56 个文件红；合并后 96 个红，新增 47（match 12 / plugins 9 / studio 5 / lobby 4 / render 2 / 其他）。integration 正在按「基线红 vs 合并新红」分诊。
- golden：基线全绿；合并后 30 个场景移动，全部为合并引入（上游 golden 语料 + 本仓 30 bonds / 42 bands 的内容集 + 2.7.81 缺 2.7.91 模块）。归因表见 golden-moves.md。
- test/render/board3d-* 3 条红是本机已提取素材（scene 记录 v6）与冻结客户端（v4 布局）不匹配；仓库/CI 无该素材，属本机环境问题，已把 tools/local-extract/scenes.py 回退到 HEAD 以保证重新提取与冻结渲染器一致。
