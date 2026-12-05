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
