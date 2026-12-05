# Phase 0 执行记录（2026-12-05）

## 命令与结果

| 步骤 | 结果 |
| --- | --- |
| `git switch -c merge/upstream-0.4.2` | 从 `align/0.3.3-Yuan` / `f33fe9518` 开出，原分支指针未动 |
| 快照提交 `bf0b91140` | 64 文件：22 个已跟踪改动 + `crimson-troupe.css` + `tools/overlimit-data.mjs` + `tools/backfill-overlimit-versions.mjs` + `docs/research/26-v79-diy-operators.json` + test/ 下 38 个门禁测试；+14,435 / −35 |
| tag `pre-0.4.2-merge` | → `bf0b91140` |
| 基线记录 `decfeab18` | `handoff/merge-0.4.2/baseline-tests.txt`（1160 行）、`baseline-golden.txt`（294 行） |

## 验收

- `git status --porcelain`：已跟踪改动 0（只剩 536 个未跟踪文件/目录，均为 `tmp/`、`handoff/shots`、`_annbuild/`、`design/`、`mods/`、`public/dev/_size-probe*` 等本地垃圾）。
- `node --test test/ui/gameLogic.test.js`：**59 pass / 0 fail**。
- `node tools/check-imports.mjs`：**3 条既有命中** —— `server/sim/nodeData.js:11-13` 的 `node:fs/node:path/node:url`（`[sim-node]`）。这是基线状态（该文件是 sim 里唯一的 Node 专用 loader，自 v0.2.4 起就存在），非默认 `--strict` 退出码 0，CI 的 imports 作业跑的就是非 strict。PLAN §4 写的「0 命中」与实测不符，记录为已知基线偏差，Phase 0 不因此修改 `nodeData.js`。
- 代理：`git ls-remote --tags upstream v0.4.2` 直连成功（`41776f6cc`），本机代理未阻断。

## 备注

- `v0.4.2` 本地 tag 已指向 `41776f6cc`，与远端一致，合并无需再 fetch。
- 快照提交里的 `ci-shards.json` 是「我方 + 38 个新测试」的权重表；合并后按 PLAN §1.4 处置（取我方），Phase 7 用 JUnit 报告重算权重。
