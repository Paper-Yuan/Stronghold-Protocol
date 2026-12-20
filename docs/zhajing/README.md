# 炸惊模拟（ZHAJING）· 数值与结构导出

给「要把炸惊这套数值结构搬进另一个工程」的人。这里把炸惊的每一个数分成两层交出来：**数据层**（模式记录、棋子/卫戍、盟约覆盖、惊变卡池、装备、策略、羁绊、召唤物、默认装配）与**代码层**（写死在实现里的效果数字，逐条带 `file:line`）。

- 数据层是 `data/modes/zhajing/*.json` 的原样子集 + 派生视图，**不是**新的数据源：本仓运行时仍只读 `data/modes/zhajing/*.json`。
- 代码层每一处都可用 `file:line` 回查，`--check` 会重新核对（见 §6）。
- `numbers.json` / `chess.json` / `garrisons.json` / `TABLES.md` 是生成物（改数值请改本仓的 `tools/build-data.mjs` 后重新导出）；`effects.json` 是人工取证后固定的输入，改它必须过 `--check`。

## 1. 文件清单

| 文件 | 内容 | 主要读者 |
| --- | --- | --- |
| `docs/zhajing/numbers.json` | 两条模式记录**原样**（含 99/21/10 张卡的池）、派生视图（逐回合表、经济、抽取参数）、全局块（bans、hiddenCore、缺省 economy）、内容（盟约 zj 覆盖、5 条新增盟约、18 条惊变羁绊、11 件装备、2 条策略、15 条召唤物、83 条默认装配）、名册索引、**字段说明 `fieldNotes`** | 要按结构导入的人 |
| `docs/zhajing/chess.json` | 199 条 `zhajing:true` 棋子的**完整记录**（白值 stats、技能、模组、卫戍、盟约、价格…） | 要搬干员内容的人 |
| `docs/zhajing/garrisons.json` | 248 条炸惊卫戍的**完整记录**（`bb` 就是特质数值） | 同上 |
| `docs/zhajing/effects.json` | 代码层逐条数值：183 条（99 我方惊变 + 21 敌方 + 10 隐秘 + 18 羁绊 + 21 盟约 + 2 策略 + 11 装备 + 锻造器），共 527 个数字，每个都带 `file:line/expr` | 要在自己引擎里复刻效果的人 |
| `docs/zhajing/TABLES.md` | 人读表：经济曲线、回合表、敌方倍率、Boss 池、商店、抽取、盟约覆盖、逐卡效果一览 | 先看数的人 |

生成与校验（在本仓根目录）：

```bash
node tools/export-zhajing-numbers.mjs           # 重新生成上面 4 个文件（不含 effects.json：它是人工取证后固定的）
node tools/export-zhajing-numbers.mjs --check   # 校验：导出是否落后于 data/modes/zhajing/*.json + effects.json 每条出处是否仍成立
```

导入方拿这套结构时，可以先对本仓的**实测读数**（`GameData` 直接读出来，不是从文件里推的）：

| 读数 | 炸惊（单人/同盟一致） | 官方 `NORMAL`（对照） |
| --- | --- | --- |
| `gd.zhajing` | `true` | `false` |
| `gd.visibleChess.length`（商店池） | 97 | 112 |
| `gd.benchSize` | 20 | 10 |
| `gd.bondLayerCap` | 9999 | `null`（= 官方 999） |
| `gd.allyScale` | `{hp:3, def:3, atk:2.5}` | `null` |
| `gd.income(r)`，r=1/2/3 | 9 / 10 / 11 | 4 / 5 / 6 |
| `gd.jibian().pool.length` | 99 | `null` |

## 2. 数值分布图（先看这张再动手）

| 层 | 载体 | 数量 | 在本仓谁读 | 导出位置 |
| --- | --- | --- | --- | --- |
| 模式 | `config.modes.mode_single_zhajing` / `mode_multi_zhajing` | 2 条、约 50 键 | `server/match/gamedata.js` | `numbers.json` → `modes` |
| 经济 | 模式记录里的 `economy` 嵌套块（深合并到 `config.economy` 之上） | 收入曲线 38 档、利息 1/5/2、整备格 20… | `gamedata.income/benchSize/chessPrice`、`player/round.js` | `derived.*.economy`、TABLES §2 |
| 回合 | 模式记录里的 `rounds` / `enemyScale` / `bossHpScale` / `bossWeights` | 15 回合 + 2 套倍率表 | `gamedata.roundCfg/combatTimeLimit/baseEnemyScale/bossPoolHp` | `derived.*.rounds`、TABLES §3/§4 |
| 棋子 | `data/modes/zhajing/chess.json` 里 `zhajing:true` 的记录 | 199 条 = 99 个干员位（98 对 a/b + 斯卡蒂 3 条：`chess_zj_34_a/b` 与 `chess_zj_pure_b`；合成的普通半身 `chess_zj_pure_a` 不在其中） | `gamedata.visibleChess()` | `chess.json` |
| 卫戍 | `data/modes/zhajing/garrisons.json` 的 `garrison_zj_*` / `garrison_mujica_*` | 248 条 | 只经 `chess[].garrisonIds` 可达 | `garrisons.json` |
| 盟约 | `data/modes/zhajing/bonds.json` 的 `zj` 覆盖块（21 条）+ `zjOnly:true` 新盟约（5 条） | 21 + 5 | `sim/content/bonds/addon/*`、`shared/zjBonds.js` | `content.bondZj` / `content.bondZjOnly` |
| 惊变羁绊 | `data/modes/zhajing/jibianBonds.json` | 18 条（tiers/members/effect） | `sim/content/jibianBonds.js` | `content.jibianBonds` |
| 装备 | `data/modes/zhajing/items.json` 里 `zjOnly:true` | 11 件 | 引擎按记录自身的 `buffs` / `params` 生效（`items/battle.js` 的 `BY_EFFECT`）；少数行为在 `bonds/addon/{battle,meta}.js` 与 `jibian.js` | `content.items` |
| 策略 | `data/modes/zhajing/bands.json` 里 `zjOnly:true` | 2 条（祀 / 山岸风花） | `sim/content/bands/{meta,battle}.js` | `content.bands` |
| 召唤物 | `data/modes/zhajing/backups.json` 的 `tokens` 子集 | 15 条（13 条被棋子引用 + 结城理 2 个 Persona） | `sim/simdata.js rawToken()` | `content.tokens` |
| 默认装配 | `data/modes/zhajing/zjDefaultLoadout.json` | 83 条 | 客户端干员调配预填 | `content.defaultLoadout` |
| 惊变卡**面** | 模式记录的 `jibian.pool` / `enemyJibian.pool` / `enemyJibian.hidden.pool` | 99 + 21 + 10 | `choices.js`、`spDraft.js`、`phases.js` | `content.jibianCards` 等 |
| 惊变卡**效果** | **代码**：`server/sim/content/{jibian,ejibian}.js` | 99 + 21 + 10 张 | 见 `effects.json` 每条的 `file:line` | `effects.json` |
| 锻造器 | `shared/forgeData.js` + `server/sim/content/forge.js` | 24 个数字 | 同上 | `effects.json` → `forge` |

惊变卡**没有** `data/effects.json` 记录：它的数值写在 `server/sim/content/jibian.js` / `ejibian.js` 的实现里（`shared/plugins/validate.js` 对 `zjOnly`/`jibian` 前缀放行）。所以只搬 data 是搬不到卡牌效果的，这一层必须看 `effects.json`。

## 3. 引入顺序（按依赖走，每步都能独立验证）

1. **模式记录**：把 `numbers.json` 的 `modes` 两条原样合进你的 `config.modes`。注意三处随附改动：
   - `config.bans.ZHAJING = {core:3, addon:4}`（禁盟约数量，**不是**包内 `gamedata.js` 的兜底 `{2,2}`）；
   - `config.hiddenCore.difficulties` 追加 `"ZHAJING"`（少它就永远不出隐秘核心）；
   - `economy` 是**嵌套块**，运行时要深合并到你的全局 `config.economy` 之上（炸惊的 `benchSize:20` 就是这条路生效的）。`leftoverFundsLost:false` 才是「资金不清零」，别写成 `true`。
2. **内容记录**：`chess.json` → 你的棋库；`garrisons.json` → 你的卫戍表（按 id 挂到 `chess[].garrisonIds`）；`items` / `bands` → 你的装备与策略表；`jibianBonds` → 惊变羁绊表；`tokens` → 你的召唤物表；`defaultLoadout` → 客户端预填表。
3. **三个标记**（隔离全靠它们，别只看 id 前缀）：`chess.zhajing === true`（棋子）、`zjOnly === true`（装备/策略/盟约）、`bonds[x].zj`（盟约覆盖块）。凡「官方池」的判据都要显式排除它们，否则炸惊内容会漏进普通模式。§4 给了本仓的每一个门。
4. **惊变系统**：卡面从 `content.jibianCards` / `enemyJibianCards` / `hiddenJibianCards` 取，抽取参数取 `derived.*.jibian` 与 `enemyJibian`（`cards`3、`rerolls`4、稀有度权重、`noCoreBondLegendWeight`20、敌方 R1/R6、隐秘 R15）；效果按 `effectId` 去 `effects.json` 对号实现。
5. **代码层效果**：`effects.json` 每条 `numbers[]` 就是「这个效果在这个位置写了什么数」。`status` 四态见 §6；`inert`/`partial` 的条目要先读 `notes`，它们往往说明「这一半没接」。
6. **界面参数**：敌方惊变与隐秘惊变的揭示动画（`flickerMs` 3000/2200、`resultMs` 3000/1800）、惊变一览在局外二级页、锻造器挂点——这些是纯客户端数，和玩法数值一起在模式记录里。

## 4. 三个标记与它们的门（照抄这张表，隔离就成立）

| 标记 | 挂在哪 | 作用 | 本仓的门（照抄位置） |
| --- | --- | --- | --- |
| `zhajing: true` | 棋子记录（199 条，全部 `visible: false`） | 把炸惊棋库与官方 112 条隔开；商店池/名册都按它筛 | `gamedata.visibleChess()` 的 zhajing 分支（商店池 97 = 名册 99 − `grantOnly` 2 位：重岳、白铁 只能由策略授予） |
| `zjOnly: true` | 装备 11、策略 2、盟约 5 | 非炸惊局看不到也选不到 | `gamedata.shopItemsByTier()`、`bandAllowed()`、`bandIds()`、客户端 `public/js/ui/zjView.js` 的 `officialBands()` |
| `bonds[x].zj` | 21 条既有盟约 | 炸惊口径的数值覆盖（`bb` 改写 + 文案），**不是**新盟约 | `sim/content/bonds/addon/zjbonds.js` 读 `bb.zj_*`；`shared/zjBonds.js` 只在炸惊视图里装 |
| `difficulty === 'ZHAJING'` | 房间/模式 | 总门：`gd.zhajing` | `gamedata.js:332` 的 `this.zhajing = isZhajingMode(modeId) \|\| isZhajingDifficulty(mode.difficulty)`（两个判据都在 `shared/zhajing-constants.js`） |

## 5. 十二个最容易抄错的点

1. `bans.ZHAJING` 是 `{core:3, addon:4}`；包内 `gamedata.js` 的 `DEFAULTS` 写 `{2,2}`，那是数据缺失时的兜底，抄它会让禁选偏小。
2. `hiddenCore.difficulties` 是**增量**：本仓原表有 `NORMAL/HARD/ABYSS/ANNIHILATION`，追加 `ZHAJING`；漏了就是「永远不出隐秘核心」。
3. 模式 `code` 用 `AC-8`、`sortId:7`。包内写 `AC-5/6` 是从湮灭继承的撞码，照搬会出现两条 `AC-5`。
4. 模式 `name` 用「炸惊模拟」，不要带 `（BETAv0.799325）` 这种内部构建号。
5. `leftoverFundsKept:true`（包内正向声明）→ 本仓 `economy.leftoverFundsLost:false`。写成 `true` 会让资金每回合清零。
6. `benchSize: 20` 只在 `economy` 里；服务端读它，客户端也要读（本仓曾把 10 写死在客户端常量里，导致第 11–20 格隐形）。
7. `allyScale {hp:3, def:3, atk:2.5}` 只作用于炸惊；它同时影响「干员调配」的白值折算。
8. `bondLayerCap: 9999`（官方 999），要通过战斗 flags 传，不要改全局常量（会污染同进程的普通房）。
9. `bossHpScale` 里本仓只读 `bloodPointKey`（`bloodPointAbyss`）、`unaffectedByEnemyScale`、`hpMul`（再乘 `hiddenBossHpMul`）；`atkMul/baseHp/ladder/def` 是包内血池算法参数，本仓没有读取者。
10. `rewardOffer.sameBond / tierWeights / tierWeightsByLevel` 与 `expressPool/expressCards/expressGroups` 是两回事：前者本仓**未读**（运行时只读 `count/price`，`tierOffset/maxTier` 取缺省），后者**已接线**（`gamedata.js:993-1008`、`choices.js:432`）。
11. `enemyResMul`、`enemyCountMul`、`diyEnabled`、`bountyAfterPhase`、`specialPhaseTime` 五个键本仓**无运行期读取者**（`numbers.json` 的 `fieldNotes` 里标了 `wired:false`）。数值照抄可以，但别指望它们改变行为。
12. 惊变卡的 `effectId` 与数据记录一一对齐，但效果数值不在 data 里；`eff_jibian_*` / `eff_mujica_*` / `eff_sees_*` / `aceffect_band_zj_*` 这些 `effectId` 在 `data/effects.json` 里**不存在**，也不该存在。

## 6. 代码层数值怎么读（`effects.json`）

每条 = 一个 id（`kind` 指明种类）+ 若干 number。一个 number 的字段：

```json
{ "file": "server/sim/content/jibian.js", "line": 452, "key": "atk_pct_base", "value": 0.02,
  "expr": "0.02 * n", "unit": "攻击力 +%（× 选卡次数）", "side": "battle", "note": "可选" }
```

- `line/expr`：`expr` 必须**逐字**出现在该行（折叠空白后比较）；`--check` 就是这么验的。
- `value`：`expr` 的求值结果。带运行时变量的表达式（如 `0.02 * n`）取其中的常数系数，`note` 会写明。
- `kind`：`ref` = 引用（棋子 id、常量名、计数器键，value 是字符串或常量值）；`list` = 数组档位表；缺省 = 数值或三档表对象。
- `side`：`battle` 战斗内 / `prep` 整备期 / `both`。
- `status`：`implemented` 已接、`partial` 一半（另一半无读取者或没做）、`inert` 没有可生效的数值、`data-driven` 值在 data 记录里、代码只透传。

当前 183 条里：implemented 134、partial 18、inert 17、data-driven 14（527 个数字）。`inert` 不等于「这张卡没有数值」——例如「死亡回归」的数值全在 Match 侧（`server/match/player/round.js`），卡片文件里只有一个空登记；`partial` 多数是「数值在、但某一半没接读取点」，`notes` 里写清了是哪一半。**引入方按 `status` 决定要不要实现：`inert` 的条目照本仓实现即可原地跳过。**

## 7. 已知的口径差异（文案 ≠ 代码，本仓按代码记录）

| 位置 | 文案 / 注释 | 代码 | 采纳 |
| --- | --- | --- | --- |
| `ejibian_qiangqiang` | 牌面 +20% | `1.16`（+16%，参考包同值） | 代码 |
| `ejibian_gaodingtouer` | 牌面 +30% | `1.24`（+24%，参考包同值） | 代码 |
| `chess_item_jibian_jisusongda_*` | `implFormula` 说「包裹结算未实现」 | `jibian.js` 已实现开包（`openPackageOnEquip`） | 代码 |
| `chess_item_jibian_banteng` | `implFormula` 说「每回合 +4 资金」 | 只累加计数器，无出售/兑付读取点 | 代码（partial） |
| `jibian_heishan` | `jibian.js` 头注释说「等锻造器落地，inert」 | 锻造器已接线，暴击链路成立 | 代码（implemented） |
| `jibian_xingjieshenti` | 「我方每个干员」 | 只作用于场上（`fieldOnly`） | 代码 |
| `ejibian_tiantangzhizao` | 注释写「20 个真实秒」 | `80` 游戏秒 ÷ ×2 = 40 真实秒（与牌面 −40s 一致） | 代码 |

完整清单在这些条目的 `notes` 里；`docs/ZHAJING.md` 的附录与 `docs/research/18/19` 的 `_doc` 是原始取证记录。

## 8. 出处与再生成

- 结构/隔离设计：`docs/ZHAJING.md`（钩子清单与不变量）
- 原始取证：`docs/research/17-zhaijing-mode.json`、`18-zhaijing-content.json`、`19-zhaijing-jibian.json`、`21-zhaijing-default-loadout.json`
- 玩法包清单与验收：`handoff/ZHAJING-INVENTORY.md`、`handoff/ZHAJING-COVERAGE.md`
- 本目录：`numbers.json` / `chess.json` / `garrisons.json` / `effects.json` 由 `tools/export-zhajing-numbers.mjs` 生成或校验；`effects.json` 是人工取证后固定的输入，改动后必须过 `--check`。
