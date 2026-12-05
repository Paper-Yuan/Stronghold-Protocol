# 上游 v0.4.0–v0.4.2 合并整合方案

> 状态：**只调研与出方案，未合并、未改动任何代码**。
> 基线：我方 `f33fe9518`（`align/0.3.3-Yuan`，版本号 `0.3.3-Yuan`）／上游目标 `v0.4.2` = `41776f6cc`（2026-12-04）／merge-base `f07b89650`（2026-10-25）
> 日期：2026-12-05　｜　前序调研：`handoff/merge-0.4.0/`（只覆盖 0.4.0，数字已被本文取代）

---

## 0. 一页结论（下个会话先读这一页）

1. **范围是三个 release，不是三个 tag 的堆叠**：0.4.0（规程·序列Ⅰ）→ 0.4.1（规程大厅/主题/自选编队/画布商店）→ 0.4.2（第三期下半 + 主题配色 + 手机渲染）。三者合计 **1016 个提交、1372 个文件、+222,434 / −13,508 行**。
2. **冲突 162 个**（`git merge-tree HEAD v0.4.2` 实测），真正需要判断的约 25 个；其余按簇规则批量处置。热点：`public/js` 39、`server/match` 25、`server/sim` 13、`public/css` 12、`test/ui` 10、`data/versions` 6。
3. **比冲突更危险的是 1098 个「我方没改、上游改了」的静默取用文件**（代码 1022 个）。其中 `public/js` 152 个、`test/ui` 195 个：若只做 `git merge` 不显式回退，前端会整棵变成上游一代，与业主「我的版本不受影响」直接冲突。**必须按名单显式回退**（Phase 1.1）。
4. **路线：单次正向合并到 `v0.4.2` + UI 冻结 + 规程休眠**（沿用 0.4.0 调研的路线 B，扩到 0.4.2）。不登记 `act3autochess@V3_1` / `@V3_1_1`，`LOBBY_DEFAULT_VERSION` 保持 `act2autochess`；`public/`（js/css/i18n/dev/index.html）与 `test/ui` 整棵保我方。
5. **版本号**：保持 `0.3.3-Yuan` 不升（业主 2026-11-15 决定）。若升，需同步改 `package.json`、`shared/constants.js`、`electron-builder.yml`、`android/app/build.gradle`、客户端展示五处——本轮不做。
6. **三个必须先解决的地雷**（都不在冲突清单里）：`tools/build-data.mjs` 静态 import 未入库的 `tools/overlimit-data.mjs`（HEAD 上 `npm run build-data` 直接崩）；上游 0.4.2 把 `data/versions/act3autochess-v3_1_1/` 带进仓库而我们不生成规程数据；`shared/versions.js` 的上游默认值会把大厅默认版本翻到规程。
7. **工作量**：两个子代理并行 + Lead 管 git，约 **8–10 个工作日**（0.4.0 调研估的 8–12 天，0.4.1/0.4.2 的增量主要在前端，已被 UI 冻结吸收）。

---

## 1. 事实基线（2026-12-05 实测）

### 1.1 版本与提交

| 项 | 值 |
| --- | --- |
| 我方 HEAD | `f33fe9518` — 2026-11-04，分支 `align/0.3.3-Yuan`，`package.json` = `0.3.3-Yuan` |
| merge-base | `f07b89650` — 2026-10-25，v0.3.3 hotfix（上游尖端，也是两边的共同祖先） |
| 上游 v0.4.0 | `b6d8b2ef4` — 2026-11-15 11:05（tag 已推送，master 其后 +1 个 `.gitattributes` 提交） |
| 上游 v0.4.1 | `3af8a386d` — 2026-11-30 23:46（发布 2026-12-01） |
| 上游 v0.4.2 | `41776f6cc` — 2026-12-04 17:10（**本轮目标**） |
| 上游 master | `8c3c66960` — 0.4.3 **未发布**（只有文档/主题指南），**不在范围** |
| 分叉 | 本地 **领先 370 / 落后 1016** 提交；merge-base 即 base，双方提交完全平行 |
| 其它远端 | `origin/align/0.3.0` 无新提交；`forge/jingjiangze/xinhai/bbleae` 无新提交 |

### 1.2 上游增量

| 区间 | 提交 | 文件 | 行数 |
| --- | --- | --- | --- |
| base → v0.4.0 | 477 | 902 | +111,869 / −8,905 |
| v0.4.0 → v0.4.2 | 540 | 897 | +120,011 / −14,037 |
| **base → v0.4.2** | **1016** | **1372** | **+222,434 / −13,508** |

0.4.1/0.4.2 的内容（详见 `CHANGELOG.md` 上游版）：

- **0.4.1（12-01）**：规程大厅按官方录像重做（个人/联合模拟、难度选择界面）、「更换主题」与主题导入、协议数据库/卫戍百科、干员调配卡片视图与白色详情面板、自选编队官方界面、`SP_MAX_SPECTATORS`、同盟盟约速查、规程英文文本、盐坨子炮官方模型、设置六分类+搜索、画布商店（可露希尔预制体）、外观插件语音、手机渲染修复一批。
- **0.4.2（12-04）**：新版本「**第三期下半**」（`act3autochess@V3_1_1`，12-02 更新）并设为大厅默认；对局自有界面跟随主题配色、主题包可为弹窗/头像框供图、可露希尔棋盘电视；六个官方版本可选；主题语音跟随语音语言；规程装备/盟约/商店/领袖/机器人修复约 40 条；手机平板整屏界面显存优化（§37.413）。
- **数据链**：`data/versions/` 在 v0.4.2 有 5 个目录：`act1autochess`、`act1autochess-v1_1`、`act2autochess-v2_1`、`act3autochess-v3_1`、`act3autochess-v3_1_1`。
- **版本注册表**（`shared/versions.js@v0.4.2`）：6 个版本，`DEFAULT_VERSION = 'act2autochess'`，`LOBBY_DEFAULT_VERSION = 'act3autochess@V3_1_1'`。

### 1.3 冲突与静默取用（v0.4.2 实测）

```text
git merge-tree --write-tree --name-only HEAD v0.4.2
→ CONFLICT 162 个
```

| 域 | 冲突 | 处置基调 |
| --- | --- | --- |
| `public/js`（含 ui/screens/render） | 39 | **整棵保我方**（仅 2 段逻辑例外，见 §5.2） |
| `server/match`（match/ + player/） | 25 | 手工融合（本层最硬） |
| `server/sim`（content/ 为主） | 13 | 手工融合 / 4 个 kit 取上游 |
| `public/css` | 12 | 保我方；只摘 `--inf-*` 无关的上游新变量 |
| `test/ui` | 10 | 保我方（UI 冻结的配套） |
| `data/versions/*` | 6 | **不合并，重生成** |
| `docs/design` + `docs/*.md` | 12 | 手工融合（受两道文档门约束） |
| `public/i18n` | 4 | 以 `zh.json` 为源重生成 |
| `tools/*` | 6 | 以我方为骨架融合（`build-data` 最硬） |
| `test/golden` | 2 | **重算** |
| `shared/`（constants/protocol/versions/standIn） | 4 | 手工融合（协议地基，最高优先） |
| 根（package/lock/README/CHANGELOG/ci-shards） | 5 | 手工融合 |

**静默取用（我方未改、上游改了）1098 个，代码 1022 个**：

| 区 | 数量 | 说明 |
| --- | --- | --- |
| `test/ui` | 195 | UI 冻结 → 必须回退 |
| `public/js` | 152 | UI 冻结 → 必须回退 |
| `server/sim` | 138 | 取上游（本层目标） |
| `test/match` | 88 | 取上游 + 补我方断言 |
| `test/render` | 57 | 取上游（渲染测试，跟随 sim/render） |
| `data/versions` | 41 | 不取，重生成 |
| `test/golden` | 33 | 重算 |
| `server/match` | 29 | 取上游（本层目标） |
| 其余 `test/*` | 71 | 取上游 |

> 判定命令：`git diff --name-only f07b89650 v0.4.2` 减去 `git diff --name-only f07b89650 HEAD` 减去冲突清单，结果存 `handoff/merge-0.4.2/silent-take.txt`。

### 1.4 当前工作区（合并前必须清场）

```text
22 个已跟踪改动（+320 / −35）
535 个未跟踪文件
```

已跟踪改动（就是「局内皮肤 crimson-troupe + appApi + 桌面离线构建」这批未提交的工作）：

```text
android/app/src/main/assets/bundle.parts   ci-shards.json            docs/design/client.md
docs/history/0.3.3.md                      public/dev/game-mock.html public/i18n/{en,ja,ko,zh-TW}.json
public/index.html                          public/js/screens/game.js public/js/ui/gameLogic.js
public/js/ui/gameLogic/settings.js         public/js/ui/settings.js  public/js/ui/shopBar.js
public/shared/infiniteMode.js              public/sim/content/overlimitNegative.js
scripts/build-desktop.mjs                  server/index.js           test/app-api.test.js
test/docs-paths.test.js                    test/ui/gameLogic.test.js
```

必须入库的未跟踪文件（**不提交就不可构建**）：

```text
public/css/screens/crimson-troupe.css
tools/overlimit-data.mjs          （build-data.mjs:55 静态 import）
tools/backfill-overlimit-versions.mjs
docs/research/26-v79-diy-operators.json
test/ 下 38 个 *.test.js（超限/炸惊/湮灭/皮肤/VFX 门禁）
```

其余 497 个未跟踪文件（`handoff/shots` 182、`tmp/` 约 250、`_annbuild/`、`design/`、`mods/`、`.tmp-*`）**不入库**，与上游新增路径无同名冲突，不阻塞合并。

---

## 2. 裁决（业主口径，不可协商）

1. **我的版本不受影响**：超限盟约（`overlimit`）、炸惊（`zhajing`）、湮灭模拟、ARG 页面、七套局内皮肤、双端打包（桌面 electron / Android）、移动端间距与触控，全部保留且行为不变。
2. **把上游大版本纳入**：引擎、规则、人机、工具链、测试基建、规程代码与数据（休眠）都进；**界面不换成上游一代**。
3. **规程休眠**：`shared/versions.js` **不登记** `act3autochess@V3_1` / `act3autochess@V3_1_1`；`LOBBY_DEFAULT_VERSION` 保持 `act2autochess`；`data/versions/act3autochess-v3_1{,_1}/` 不生成、不入库。
4. **永久黑名单**：禁止合并上游 PR #149（`ede8e7e7`，盟约收起/展开：`.bonds-toggle`、`.gm__bond-list`、`bondsCollapsed`）——844×390 下约 55px 棋盘触控漂移。见 `.agents/rules/upstream-sync.md`。
5. **确定性**：`server/sim` 不引入 `Math.random` / 时钟；只用 `detmath.js`；不碰 golden 的随机种子。
6. **golden 口径**：从「零位移」改为「**零不可解释位移**」——每条位移必须能指名上游提交；上游把 golden 改成按版本分目录（`test/golden/<slug>/*.json`）且 id 位置生成，`diy-136/137` 的既有授权作废、重新认定。
7. **生成物**：`data/*.json` 一律重生成，禁止文本合并；我方超限/炸惊数据写在 `tools/build-data.mjs` + `tools/overlimit-data.mjs`，重跑才长回来；`zjDefaultLoadout.json` / `skins*.json` 是独立产物不受影响。
8. **i18n 门**：改成 delta 门（相对 HEAD 不新增缺失）。上游 4 个语言包冲突以 `zh.json` 为源重生成。
9. **格式**：两空格缩进，禁 Tab；`npm run ci` 必须过。

---

## 3. 团队与写作用域

| 角色 | 模型 | 写作用域 | 职责 |
| --- | --- | --- | --- |
| **Lead（我）** | deepseek-v4.1-flash | `.git`（分支/合并/提交）、`handoff/` | Phase 0 清场、Phase 1 机械裁决、`shared/versions.js`、最终 diff 审查、跑门禁、写 PR |
| **integration（子代理 A）** | `tihu/deepseek-v4.1-flash` | `server/sim/`、`server/match/`、`server/lobby.js`、`server/http/`、`server/ai/`、`shared/`（除 versions.js）、`tools/`、`data/`、`test/`（除 `test/ui`、`test/render`）、`package.json`、`CHANGELOG.md` | Phase 2–4：引擎/对局/大厅/工具/数据重生成；每组合完跑该组定向测试 |
| **frontend（子代理 B）** | `tihu/kimi-k3.1-pro` | `public/js/`、`public/css/`、`public/i18n/`、`public/dev/`、`public/index.html`、`test/ui/` | Phase 5：UI 冻结执行与审计、新旧后端契约对齐（阶段名/协议字段/视图载荷）、摘 2 段上游逻辑、跑 UI 测试、性能回归 |

> **模型说明**：业主原定 minimax-m4（前端）/ glm-5.4（整合），但本会话只允许 `tihu/deepseek-v4.1-flash` 与 `tihu/kimi-k3.1-pro` 两个子代理路由（minimax/glm 均返回 “not allowed for this Session”）。若之后在 DSH 里加了路由，直接换 `spawn_teammate` 的模型即可，分工不变。

**协作纪律**（写进每个子代理的 prompt）：

- **只有 Lead 跑 `git` 写操作**（`add/commit/merge/checkout/rm`）。子代理只编辑文件、跑测试。
- 子代理每次开工前 `team_task_list` 领取自己的任务，完成后 `team_task_update ... complete`。
- 写作用域不重叠；跨域改动先在共享任务里留言，由 Lead 裁决。
- 中间态一定红，**不要用「边合边跑全量测试」当验收**；只跑本组定向测试。
- 每个子代理汇报格式固定：`改了什么 / 为什么 / 跑了哪些测试（贴 summary 行）/ 遗留问题`。

---

## 4. 执行阶段

### Phase 0　清场（0.5 天，Lead）

```powershell
# 0.1 从当前 HEAD 开合并分支（保留工作区，不碰 align/0.3.3-Yuan）
git switch -c merge/upstream-0.4.2

# 0.2 提交「合并前快照」：22 个已跟踪改动 + 必须入库的未跟踪文件
git add -u
git add public/css/screens/crimson-troupe.css tools/overlimit-data.mjs tools/backfill-overlimit-versions.mjs
git add docs/research/26-v79-diy-operators.json
git add test            # 38 个未跟踪测试；test/ 下没有其它未跟踪垃圾
git commit -m "chore(merge): 0.4.2 合并前快照 —— 局内皮肤/超限与炸惊门禁/生成器入库"

# 0.3 打基线 tag
git tag pre-0.4.2-merge

# 0.4 基线记录
node tools/test-run.mjs --list  > handoff/merge-0.4.2/baseline-tests.txt
node tools/golden.mjs --list    > handoff/merge-0.4.2/baseline-golden.txt
```

**验收**：`git status --porcelain` 只剩未跟踪目录；`node --test test/ui/gameLogic.test.js` 全绿；`node tools/check-imports.mjs` 0 命中。

> 若想更保守：先 `git stash push -u -m pre-0.4.2` 再开分支，但 535 个未跟踪文件里有 `tools/overlimit-data.mjs` 这类构建依赖，stash 后必须 `stash pop` 回来——**不推荐**，直接提交快照更稳。

### Phase 1　合并 + 机械裁决（0.5 天，Lead）

```powershell
git merge --no-commit --no-ff v0.4.2     # 预期 162 冲突
```

**1.1 UI 冻结：`public/` 的界面部分 + `test/ui` 整棵回退到我方**

```powershell
# 上游在 UI 侧的全部改动路径（排除 public/sim、public/shared、public/data 三个镜像目录）
git diff --name-only f07b89650 v0.4.2 -- public/js public/css public/i18n public/index.html public/dev test/ui > tmp/ui-paths.txt

Get-Content tmp/ui-paths.txt | ForEach-Object {
  $p = $_.Trim(); if (-not $p) { return }
  git cat-file -e "HEAD:$p" 2>$null
  if ($LASTEXITCODE -eq 0) { git checkout HEAD -- $p }          # 我方有的：取回我方
  else { git rm -f --ignore-unmatch $p; Remove-Item -Force -ErrorAction SilentlyContinue $p }  # 上游新增：删除
}
```

**1.2 数据冻结**

```powershell
git checkout HEAD -- data
git rm -r --cached --ignore-unmatch data/versions/act3autochess-v3_1 data/versions/act3autochess-v3_1_1 2>$null
Remove-Item -Recurse -Force data/versions/act3autochess-v3_1, data/versions/act3autochess-v3_1_1 -ErrorAction SilentlyContinue
```

**1.3 规程休眠：`shared/versions.js`**

- 保留我方 `baseRoomMode` 等自有字段与 `DEFAULT_VERSION = 'act2autochess'`；
- 保留上游的 `family` 注释与 typedef（`covenant` / `regulation`），但 **`VERSIONS` 里删掉 `act3autochess@V3_1` 与 `act3autochess@V3_1_1` 两条**；
- `LOBBY_DEFAULT_VERSION` 改回 `'act2autochess'`；
- 同步 `public/shared/versions.js`（镜像，`tools/sync-static-web.mjs` 会重生成）。

**1.4 根文件**

- `package.json`：取上游 `0.4.2` 的 scripts/依赖结构，但 `"version"` 保留 `0.3.3-Yuan`；`engines.node` 取上游 `>=22`。
- `package-lock.json`：`npm install --package-lock-only` 重生成（不要文本合并）。
- `CHANGELOG.md`：我方条目置顶，上游 0.4.0/0.4.1/0.4.2 三段折叠进「上游合并」小节。
- `ci-shards.json`：取我方 + 上游新增分片（先看 `docs/CI.md` 的分片契约）。

**验收**：`node tools/check-imports.mjs` 0 命中；`git status` 只剩预期手工融合文件。

### Phase 2　`shared/` + `server/sim`（1.5 天，integration）

| 顺序 | 文件 | 要点 |
| --- | --- | --- |
| 1 | `shared/constants.js` | 两侧 `PHASE` 都要（上游 `CUSTOM_CHECK` 保留但休眠）；`GEO` 用我方参数化版 + 上游 `TEMP_*` 别名 |
| 2 | `shared/protocol.js` | additive：双方字段都留；`p2p.*` 整段不取 |
| 3 | `shared/standIn.js` | 取上游 + 我方补位字段 |
| 4 | `server/sim/battle/blocking.js` | 取上游（我方改动 ≤5 行，贴回） |
| 5 | `server/sim/content/garrisons/{meta,battle}.js` | 上游重写 `makeInstance`/`_garInstances`；我方 104 行整体重贴 |
| 6 | `server/sim/content/bonds/core.js` | 先合上游（阿戈尔吞噬/复活 + `reg.installExtra`），再贴我方超限/炸惊 bond |
| 7 | `server/sim/bands/battle.js`、`devices.js`、`support/index.js` | 取上游 + 我方增量 |
| 8 | `server/sim/content/kits/index.js` + 4 个 kit | `op-dminon` / `op-oxi` / `op-tocka` / `op-chen3` **整份取上游**（上游是超集，带业主实测修复） |

**定向验收**：`node --test test/sim/ test/content/ test/kits/`（含 `op_siege`、`zj-*`、`overlimit-*`）。

### Phase 3　`server/match`（2 天，integration）

| 顺序 | 文件 | 要点 |
| --- | --- | --- |
| 1 | `gamedata.js` | 我方 998 行地基；上游新增版本化读取，保留我方 API |
| 2 | `PlayerState.js` → `phases.js` | 上游 `CUSTOM_CHECK` / `bondGroup` + 我方超限轮次/多队联防/炸惊惊变/外部 AI；**两个新阶段都要** |
| 3 | `prep/combat/settle/views/bossRounds/intents/infra/platform/spDraft` | 逐个融合；`spDraft.js` 调 `beforePrepOffers()` 必须在 `phases.js` 里存在 |
| 4 | `player/*` | 取上游 + 我方 play set / 蚀流 |
| 5 | `bot.js` | 取上游（+2475/−306）+ 复贴我方 11 处；`test/golden/matches.json` 会移动 |
| 6 | `server/lobby.js` | **先砍 P2P 段**，再融合 laddered/spectator（可选）与我方 play set/蚀流/12 人房/模组 |

**定向验收**：`node --test test/match/`（先跑 `overlimit-*`、`zhajing-*`、`zj-*`，再跑 `runner/bot/lobby`）。

### Phase 4　`server/http` / `server/ai` / `tools`（1 天，integration）

- `server/http/config.js`：`versionsFrom()` 保持「不设 `SP_VERSIONS` 时启用注册表全部 id」，注册表已删 act3 → 默认仍是盟约四期。
- `tools/build-data.mjs`：**以我方为骨架**（我方版比上游短 689 行但输出更多字段），把上游的「gamedata 钉 commit / `layout: 'regulation'` / `tools/versions/*`」按块并入；保留 `import './overlimit-data.mjs'`。
- `tools/versions/*.mjs`：只保留盟约四期的 profile；**不建 act3 profile**。
- `tools/assets/*`、`tools/local-extract/*`、`tools/package.mjs`、`tools/balance.mjs`：取上游 + 我方桌面/Android 打包参数。
- `scripts/build-desktop.mjs`：保留我方「本地 Electron 分发，不联网下载」改动。

**定向验收**：`node tools/check-imports.mjs`、`node --test test/data.test.js test/build-data-refresh.test.js`（注意：缺 `.cache/gamedata@<sha>` 时这些测试会 **skip 假绿**，必须看输出确认没 skip）。

### Phase 5　前端契约整合（1 天，frontend）

UI 冻结不等于前端无事可做。frontend 的活是**让冻结的界面接住新后端**：

1. **契约审计**：`PHASE.CUSTOM_CHECK`、`g.bondGroup`、`g.diyBring` 三处强制字段（我方 UI 只认 `INFO_CHECK`/`BAND_DRAFT`）；`spDraft`/`bossRounds` 新方法；`views` 载荷新增字段。
2. **两段例外**：`public/js/ui/richText.js` 的概率 clamp、`public/js/ui/matchChrome.js` 的 `quitMatch`。
3. **不引入**：上游 0.4.0+0.4.1+0.4.2 的 44 + 62 个前端新文件（主题引擎、画布商店、规程大厅、prefab HUD），一个都不带；两套「皮肤」入口并存会互相打架。
4. **i18n**：`zh.json` 为源，`node tools/i18n.mjs check --all --strict` 改 delta 门；后端最小补 7 条 msgid。
5. **UI 测试**：`node --test test/ui/`、`test/client-static.test.js`；`SP_E2E=1` 视 Chrome 可用性。

**定向验收**：`node --test test/ui/ test/client-static.test.js` 全绿；`public/` 下 `git diff HEAD --name-only` 只剩两段例外。

### Phase 6　数据重生成 + golden（1 天，integration）

```powershell
node tools/build-data.mjs          # 需要网络补 .cache/gamedata@<sha>（约 50–100 MB）
npm run skins
node tools/sync-static-web.mjs     # 无条件跑：public/{sim,shared,data} 是镜像
npm run golden:update              # 逐条归因后再提交
```

**golden 归因表**：每条位移写进 `handoff/merge-0.4.2/golden-moves.md`，列「场景 / 旧值 / 新值 / 上游提交 / 是否我方特性导致」。

### Phase 7　验证 + 交付（1 天，Lead）

```powershell
npm run ci            # npm test + smoke + lint + imports + types
npm run golden
node --test test/docs-consistency.test.js test/docs-paths.test.js
node tools/i18n.mjs check --all --strict
```

浏览器套件按需：`SP_E2E=1`、`SP_REAL_E2E=1`、`RENDER_E2E=1`、`SIM_E2E=1`。

**交付**：`merge/upstream-0.4.2` 分支 + PR（标题一行、说明写 what/why/sources/`[ASSUMED]`/测试 summary/golden moves）；**不合并回 `align/0.3.3-Yuan` 直到业主验收**。

---

## 5. 冲突簇处置表

### 5.1 批量规则

| 簇 | 规则 |
| --- | --- |
| `public/**`（UI） | 取我方；上游新增删除（Phase 1.1 脚本） |
| `test/ui/**` | 取我方（UI 冻结配套） |
| `data/**`、`data/versions/**` | 不合并，重生成；act3 目录不生成 |
| `test/golden/**` | 重算 + 归因 |
| `docs/history/**` | 取上游（新版本记录）；`docs/design/**` 手工融合 |
| `package-lock.json` | 重生成 |
| 其余 | 逐文件手工融合 |

### 5.2 单点裁决

| 文件 | 裁决 |
| --- | --- |
| `public/js/ui/richText.js` | 摘上游概率 clamp（约 3 行） |
| `public/js/ui/matchChrome.js` | 摘上游 `quitMatch`（约 5 行） |
| `server/sim/content/kits/ops/op-{dminon,oxi,tocka,chen3}.js` | 整份取上游 |
| `shared/versions.js` | 我方骨架 + 删 act3 两条 + 默认回 act2 |
| `tools/build-data.mjs` | 我方骨架 + 上游按块并入 |
| `server/lobby.js` | 砍 P2P → 融合 |
| `server/match/match/phases.js` | 两套新阶段都保留 |
| `server/sim/content/bonds/core.js` | 先上游后我方 |
| `server/sim/content/garrisons/battle.js` | 上游重写 + 我方 104 行重贴 |

---

## 6. 地雷清单（不在冲突清单里）

| # | 症状 | 处置 |
| --- | --- | --- |
| F1 | `shared/versions.js` 上游 `LOBBY_DEFAULT_VERSION = act3autochess@V3_1_1`，`server/http/config.js` 不设 `SP_VERSIONS` 时启用注册表全部 id → 大厅默认翻到规程，我方无规程渲染路径 | 不登记 act3；默认回 `act2autochess` |
| F2 | `tools/build-data.mjs:55` 静态 import 未入库的 `tools/overlimit-data.mjs` → HEAD 上 `npm run build-data` 崩 | Phase 0 提交该文件 |
| F3 | 1098 个静默取用文件，其中 13 个 import 我方不会引入的新模块（`net.js → ./p2p.js`、`assetDownload.js → ./voiceDownloads.js`、`choiceOverlay.js → ./prefab/view.js`、`render/units.js → ../itemProgress.js` 等） | Phase 1.1 显式回退；`check-imports.mjs` 兜底 |
| F4 | 未入库的 22 个改动 + 38 个测试 + 生成器 | Phase 0 快照提交 |
| F5 | 上游「界面主题包」与我方「局内皮肤」两套机制撞车 | 不引入上游主题引擎 |
| F6 | golden 按版本分目录 + id 位置生成，`diy-136/137` 授权失效 | 零不可解释位移 + 重新认定 |
| F7 | `data/*.json` 单行 JSON 不可文本合并；上游把 gamedata 钉 commit，首次构建需联网 | 重生成；确认测试没 skip |
| F8 | `public/{sim,shared,data}` 是 `sync-static-web` 生成的镜像，手改会漂移 | 合并后无条件重跑 |
| F9 | i18n 门现在就是红的（`en` 缺 228 条） | delta 门 |
| F10 | 规程单人房 `CUSTOM_CHECK` 不限时，UI 无映射 → 卡死 | 不登记 act3 就走不到；将来登记必须同时做 UI |
| F11 | 0.4.2 新增 `data/versions/act3autochess-v3_1_1/`（体积大） | 不入库、不生成 |

---

## 7. 验证门（缺一不可）

| 门 | 命令 | 期望 |
| --- | --- | --- |
| 导入完整性 | `node tools/check-imports.mjs` | 0 命中 |
| 单元/集成 | `npm test`（`node tools/test-run.mjs`） | 全绿；注意 skip 不算绿 |
| CI 全套 | `npm run ci` | 全绿 |
| golden | `npm run golden` | 零不可解释位移 |
| i18n | `node tools/i18n.mjs check --all --strict` | delta 门通过 |
| 文档 | `node --test test/docs-consistency.test.js test/docs-paths.test.js` | 全绿 |
| 镜像 | `node tools/sync-static-web.mjs` 后 `git status` | `public/{sim,shared,data}` 无差异 |
| 确定性 | `node --test test/sim/detmath.test.js` | 全绿 |
| 构建 | `node tools/doctor.mjs` | 本地素材条目数/3D 棋盘正常 |

---

## 8. 回滚与止损

- 合并全程在 `merge/upstream-0.4.2` 分支；`align/0.3.3-Yuan` 指针不动，随时 `git switch align/0.3.3-Yuan` 回去。
- 任何阶段崩了：`git merge --abort`（Phase 1）或 `git reset --hard pre-0.4.2-merge`（Phase 0 之后）。
- **禁止**在 `align/0.3.3-Yuan` 上直接 merge。
- **禁止** `git push --force` 到任何远端。
- 若 `.git` 再次出现 Permission denied：本机 `.git/refs`、`.git/refs/heads` 的 ACL 已在 2026-12-05 修复（备份与回滚脚本在 `E:\Workbox\projects\Stronghold-Protocol\acl-recovery\`），重复症状先查该目录的 `acl-report-*.jsonl`。

---

## 9. 下个会话的第一条指令（直接粘给 Lead）

```text
读 handoff/merge-0.4.2/PLAN.md，按它执行 Phase 0 开始合并上游 v0.4.2。
模型：integration = tihu/deepseek-v4.1-flash，frontend = tihu/kimi-k3.1-pro。
你负责 git 操作与验收门；两个子代理按 §3 的写作用域分工，先在共享任务板建任务再开工。
前置：本机代理要开着（github.com 直连不通时 git fetch 会失败）。
```

---

## 10. 附：本轮侦察产物

| 文件 | 内容 |
| --- | --- |
| `merge-tree-raw.txt` | `git merge-tree HEAD v0.4.2` 原始输出 |
| `conflict-paths.txt` | 162 个冲突文件 |
| `silent-take.txt` | 1098 个静默取用文件（代码 1022） |
| `handoff/merge-0.4.0/` | 0.4.0 阶段的分域调研（`report-sim/ui/ours/infra.md`、`conflict-difficulty.csv`、`upstream-inventory.md`），数字以本文为准 |
