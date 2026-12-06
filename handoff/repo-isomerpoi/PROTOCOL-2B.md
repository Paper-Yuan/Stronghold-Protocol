# 协议 2b：规程「策略主动技能」切到 isomerpoi `bandSkill` 形状

> 状态：设计稿已由 Lead 2026-12-06 批准（4 条关键设计点原样通过；§4.4 的「旧 `g.command` 暂不移除」为明确保留），
> 服务端适配已实现，见 §5/§6 的实测结果。
> 依据：业主 2026-12-06 裁决「选 2b：改用 isomerpoi 的 bandSkill 形状，不保留我方 `priv.command` 作为唯一协议」；
> `handoff/repo-isomerpoi/REPORT.md`、`ENGINE-DIFF.md` §2.2/§3.2；iso 源码 `tmp/iso-server/guicheng-engine/shared/protocol.js`、
> `server/match/bandSkill.js`；本仓 `server/match/bandCommands.js`、`shared/commandDisplay.js`、
> `server/match/match/intents.js`、`server/match/player/commands.js`、`server/match/player/views.js`、`shared/protocol.js`。

## 0. 一句话

**消息形状换成 iso 的 `g.bandSkill` / `m.bandSkill` / `m.private.bandSkill`；执行内核仍是本仓的 `useCommand`
（`bandCommandEffects.js` + 数据里的 `aceffect_band_*`）。不搬 iso 的 43KB `BAND_SKILL_EFFECTS`。**

## 1. 证据（iso 形状，逐条）

| 项 | iso 位置 | 形状 |
| --- | --- | --- |
| C2S | `guicheng-engine/shared/protocol.js` `g.bandSkill`（:594） | `{ uid? isUid, slot? 0..63, row? 0..255, col? 0..255 }`，全部可选；**结构校验只到边界**，棋盘/商店的合法性由 match 判，回 `BAD_TARGET` / `BAD_TILE` / `SOLD_OUT` |
| S2C 广播 | `protocol.js` `m.bandSkill`（:684-688） | `{ playerId, seq, round, effectId, bandId, target }`；`seq` 是该玩家的使用计数、`round` 是回合号（都是整数，重连/回放可重建顺序），`target` 是 `{uid}` / `{slot}` / `{row,col}` / `null` |
| 私有快照 | `server/match/bandSkill.js` `bandSkillSnapshot()` | `effectId` / `skillId` / `type` / `bandId` / `active` / `level` / `levels` / `name` / `desc` / `descRaw` / `cost` / `availType` / `left` / `usesLeft` / `max` / `cooldownLeft` / `unlocked` / `unlockText` / `unlockHint` / `specialRecruit` / `targetType` / `targetFilter` / `targetFilterType` / `targetTip` / `targetScope` / `targets` (`{uids}` / `{slots}` / `{tiles}` / `{}`) / `tileMarks?` / `usable` / `reason` |
| 意图实现 | `bandSkill.js#bandSkill()`（:330-370） | 顺序：`alive` → 阶段（PREP / SP_DRAFT，非 ready）→ 有技能 → ACTIVE → 特殊招募窗口 → 次数/冷却/资金 → 目标合法 → 扣费 → 应用 → `seq` 自增 → `broadcast m.bandSkill` |
| 错误码 | `bandSkill.js` 头注释 :17-25 | 复用既有 `WRONG_PHASE` / `ALREADY` / `RATE` / `NO_FUNDS` / `BAD_TARGET` / `BAD_TILE` / `SOLD_OUT`；**不加新码、不加新 i18n 条目** |
| 选择指令 | 全仓库检索 `bandSkillChoice`：**不存在** | iso 没有 `bandSkillChoice`；它的「选择指令」走 `personalChoice`（策略内选择窗口），与 C2S 无关 |

## 2. 本仓现状（映射的另一半）

| 本仓 | 位置 | 形状 / 语义 |
| --- | --- | --- |
| C2S 旧命令 | `shared/protocol.js` `g.command`（:706） | `{ effectId, target: {} \| {uid} \| {slot 0..15} \| {row,col 在 GEO.FIELD 内} }` |
| C2S 选择 | `protocol.js` `g.commandChoice`（:711） | `{ choiceId, idx 0..2 }`（本仓替代 iso `personalChoice` 的窗口，**保留**） |
| 执行内核 | `server/match/bandCommands.js` `useCommand(ps, effectId, target, ctx)`（:178） | 校验 phase/gate/可用/资金/目标白名单（`commandTargets`）→ 扣费 → `commandPlan` 应用 |
| 视图 | `bandCommands.js` `commandView(ps)`（:141） | `effectId / bandId / iconId / type / baseCost / currentCost / availType / usesLeft / cooldown / reason / usable / unlockType / unlockParam / next / targetType / targetFilterType / targetTip / desc / descRaw / targets[]` |
| 私有视图挂载 | `server/match/player/views.js` `privateView()` | `command` → 由 `commandView` + `commandDisplayEffects`（`shared/commandDisplay.js`）拼出显示行 |
| 意图分发 | `server/match/match/intents.js:32-33` | `g.command → ps.useCommand(effectId, target)`；`g.commandChoice → ps.pickCommand(id, idx)` |
| 数据 | `data/versions/act3autochess-v3_1_1/bands.json` | `skills[]` 行：`effectId` / `targetType` / `targetFilterType` / `cost` / `availType` / `availCount` / `unlock*` / `buffs`（`aceffect_band_*` 由 `bandCommandEffects.js` + `bandMetaHandler` 消费） |
| 客户端现用 | `public/js/…`（冻结） | 读 `m.private.command` / 发 `g.command`；新 `bandSkill` 视图与旧 `command` **并行**下发 |

## 3. 映射（字段 → 本仓状态）

### 3.1 `g.bandSkill { uid?, slot?, row?, col? }` → 本仓 target

按当前生效技能行的 `targetType` **独占**（与 iso 一致；多给/少给字段都 `BAD_TARGET`）：

| `targetType` | 允许字段 | 转成本仓 target | 本仓合法目标来源（`commandTargets`） |
| --- | --- | --- | --- |
| `NO_TARGET` | 全空 | `{}` | `[{}]` |
| `COMMON_CHESS` | 仅 `uid` | `{ uid }` | 棋盘 + 手牌里**自己**的 chess（金棋/事件/国标过滤已在内） |
| `SHOP_SLOT` | 仅 `slot` | `{ slot }` | 未售出且类型匹配的商店格 |
| `MAP_TILE` | `row`+`col` 同时 | `{ row, col }` | 本地块白名单（PASSABLE / PASSABLE_AND_BUILDABLE、未占用、无本轮 marks） |

`uid` 用本仓 `isUid`；`slot` 边界取本仓商店格上限（`0..15`，iso 是 0..63，我们按自己的数据收紧，客户端不该发更大的；
收到更大值 → `BAD_MSG` 由协议层挡掉）。`row/col` 协议层只给结构边界（0..255，iso 同），**真实棋盘判定**在 match：
不在 `ps` 的 board 内 → `BAD_TILE`。

### 3.2 `m.bandSkill { playerId, seq, round, effectId, bandId, target }`

- 每次**成功**使用（新旧两个入口都算）发一条，广播给房间内所有人类（`this.broadcast`，与 `m.layer` 同级）。
- `seq`：`ps.command.seq`（新增字段，整数，从 1 起，**单调递增、不随换策略/重开回合重置**）。
- `round`：`this.round`。
- `effectId` / `bandId`：当前生效行与所属策略（`ps.command.currentEffectId` / `ps.command.bandId`）。
- `target`：本次使用的 target（`{uid}` / `{slot}` / `{row,col}` / `{}` → iso 的 `null` 表示无目标）。

### 3.3 `m.private.bandSkill`（快照）

在 `privateView()` 里新增 **`bandSkill`**，`null` 当玩家没有主动技能（旧数据/非规程策略 → 与改前一致）。字段取
iso 名字，值来自 `commandView`：

| iso 字段 | 本仓来源 |
| --- | --- |
| `effectId` / `skillId` | `commandView.effectId` |
| `type` / `active` | `.type` / `type === 'ACTIVE'` |
| `bandId` | `.bandId` |
| `level` / `levels` | 链上位置：`skillRows` 里同一 `next` 链的序号（`1..levels`，`[ASSUMED]` 与 iso 的 level 同义） |
| `name` / `desc` / `descRaw` | 策略记录（`gd.band(bandId).name`）/ 行的 `desc` / `descRaw` |
| `cost` | `.currentCost` |
| `availType` / `left` / `usesLeft` / `max` | `.availType` / `.usesLeft` / 同 / `availCount`（`DEFAULT`/`COOLDOWN` 为 `null`） |
| `cooldownLeft` | `.cooldown` |
| `unlocked` | `type === 'ACTIVE'` |
| `unlockText` / `unlockHint` | `null`（本仓只有 `unlockType/unlockParam`，无官方解锁文案；需要时由客户端按 `unlockType` 显示） |
| `specialRecruit` | `!!unusableAtSpecialRecruit` |
| `targetType` / `targetFilter` / `targetFilterType` / `targetTip` | `.targetType` / `.targetFilterType` / 同 / `.targetTip` |
| `targetScope` | `null`（本仓无 board-only 区分） |
| `targets` | iso 形状：`{ uids }` / `{ slots }` / `{ tiles: [{row,col}] }` / `{}`（由 `commandTargets` 转） |
| `usable` / `reason` | `.usable` / `.reason`（`locked` / `passive` / `cooldown` / `exhausted` / `specialRecruit` / `funds`） |
| `seq` | `ps.command.seq` |

旧 `command` 字段**照常下发**（过渡期），`commandDisplay.js` 的显示行不变。

### 3.4 错误码映射（新入口）

| 本仓 `commandView.reason` | 新 `g.bandSkill` 返回 | 旧 `g.command` 保持 |
| --- | --- | --- |
| `funds` | `NO_FUNDS` | `NO_FUNDS`（不变） |
| `cooldown` | `RATE` | `BAD_TARGET`（不变） |
| `exhausted` | `ALREADY` | `BAD_TARGET` |
| `locked` / `passive` / `specialRecruit` | `WRONG_PHASE` | `BAD_TARGET` |
| 目标不在白名单 | `BAD_TARGET`（格子越界 → `BAD_TILE`） | `BAD_TARGET` |

**不加新错误码、不加新 i18n 文案**（iso 的 `detail` 是英文/中文短句，客户端只按 code 显示）。

### 3.5 不搬 iso 的 `BAND_SKILL_EFFECTS`

iso `bandSkill.js` 43KB 的 31 个策略效果是 **iso 引擎自己的数据/实现**（它从自家 `data/bands.json` 的 `skill` 字段读）。
本仓的策略效果来自 **act3 数据的 `aceffect_band_*`**，由 `server/match/bandCommandEffects.js` + `bandMetaHandler`
（`server/sim/content/bands/meta.js`）+ `bonds/regulation.js` 应用，语义与数值以本仓数据为准。**本次只改协议形状，
不动效果表**；若将来发现某条效果两边数值不同，按 `ENGINE-DIFF` 的口径单独裁决，不随协议迁移混入。

## 4. 过渡期兼容

1. **旧 `g.command` 保留**（同 `useCommand` 内核、旧错误码语义、旧 target 形状）。新旧两个入口共用同一份
   `ps.command` 状态与次数/冷却，混用不会多扣次数。
2. **`m.bandSkill` 对新旧入口都发**：旧客户端不认该消息会忽略；新客户端用它做动画/播报。
3. `m.private.command` 与 `m.private.bandSkill` 并行；`commandDisplay.js` 仍由 `command` 驱动，新 `bandSkill`
   是给 ported 规程 UI（render-guicheng 的 `bandSkill` 面板）读的。
4. **移除旧 `g.command` / `command` 视图：待 Lead 批准（暂不移除）**。Lead 2026-12-06 明确：等 M4 阶段 2 的
   `ui/bandSkill.js` 接完、浏览器验证过、且准备发版时，再由 Lead 批准移除。在此之前旧入口与旧视图必须一直可用；
   移除时要同步：协议表、`intents.js`、`views.js`、`test/match/*command*`、`shared/commandDisplay.js` 的调用方。

## 5. 实现清单（step 2）

| 文件 | 改动 |
| --- | --- |
| `shared/protocol.js` | 新增 `'g.bandSkill'` 结构校验（全可选，`uid`/`slot 0..15`/`row,col 0..255`）；S2C 列表加 `'m.bandSkill'` |
| `server/match/match/intents.js` | `case 'g.bandSkill': return ps.useBandSkill(msg)` |
| `server/match/player/commands.js` | 新增 `useBandSkill(msg)`：字段独占校验 → 转 target → 共用 `useCommand` → 成功时 `seq++` + `broadcast m.bandSkill`；`useCommand`（旧入口）成功时也发 `m.bandSkill` |
| `server/match/bandCommands.js` | 新增 `bandSkillView(ps)`（iso 形状快照，含 `targets` 转换）；`syncCommand` 初始化 `seq` |
| `server/match/player/views.js` | `privateView()` 增加 `bandSkill: bandSkillView(this)` |
| `test/match/band-skill.test.js`（新） | 四种目标、字段独占拒绝、次数扣减（ROUND_RESET/ALL_LIMIT）、非法目标、`m.bandSkill` 的 `seq`/`round` 单调、旧 `g.command` 仍工作 |
| `test/match/` 其余 | 全绿；golden 预期零位移（协议层改动不进 sim） |

## 6. 给 M4 的客户端契约（实现后按实际字段复核）

**C2S**

| 消息 | 字段 | 何时发 |
| --- | --- | --- |
| `g.bandSkill` | `{ uid }` / `{ slot }` / `{ row, col }` / `{}`（按技能 `targetType` 独占） | 玩家点击「使用策略技能」并选好目标；`NO_TARGET` 直接空对象 |
| `g.command`（过渡） | `{ effectId, target }` | 旧 UI；新 UI 不要再发 |
| `g.commandChoice` | `{ choiceId, idx }` | 技能/奖励的选择窗口（保留，iso 无对应消息） |

**S2C**

| 消息 | 字段 | 时机 |
| --- | --- | --- |
| `m.private.bandSkill` | 见 §3.3 字段表 | 每次 `m.private` 全量刷新；值为 `null` 表示无主动技能 |
| `m.bandSkill` | `{ playerId, seq, round, effectId, bandId, target }` | 任何人成功使用后广播；`seq` 单调，作为动画去重/排序键 |
| `m.private.command`（过渡） | 旧结构 | 与 `bandSkill` 并行，供旧面板 |

**界面规则**：`usable` / `usesLeft` / `cooldownLeft` / `targets` **只读服务端**，客户端不自行计算；目标高亮直接用
`targets.uids` / `targets.slots` / `targets.tiles`。

### 6.1 客户端（M4 阶段 2）处理约定

| 场景 | 客户端行为 |
| --- | --- |
| 渲染技能面板 | 读 `m.private.bandSkill`；`null` → 面板整块不显示（该策略没有主动技能）；`type !== 'ACTIVE'` → 显示 `passive` 态 |
| 按钮可用 | `usable === true`；否则按 `reason` 显示：`funds`（资金不足）/ `cooldown`（冷却 N 回合，用 `cooldownLeft`）/ `exhausted`（本轮次数用完）/ `locked`、`passive`（未解锁/被动）/ `specialRecruit`（特殊招募窗口） |
| 目标选择 | 按 `targetType` 进入四种模式：`NO_TARGET` 直接发 `{}`；`COMMON_CHESS` 高亮 `targets.uids` 中的棋子，点击其 uid 发 `{uid}`；`SHOP_SLOT` 高亮 `targets.slots` 的商店格，发 `{slot}`；`MAP_TILE` 高亮 `targets.tiles`，发 `{row,col}`（**不要**同时带 uid/slot） |
| 使用成功 | 收到自己的 `m.bandSkill`（`playerId` 是自己且 `seq` 比上次大）→ 播技能动画/音效；别人的 `playerId` → 侧栏播报。`seq` 是去重/排序键（重连后从快照的 `bandSkill.seq` 继续） |
| 失败 | 顶层 `error` 按既有 i18n 显示：`ALREADY`/`RATE`/`NO_FUNDS`/`WRONG_PHASE`/`BAD_TARGET`/`BAD_TILE`/`BAD_MSG`（都是既有条目，无需新增文案） |
| 刷新时机 | `m.private.bandSkill` 随每次 `m.private` 全量下发；使用后服务端会重新发 `m.private`（`ps.dirty` 语义不变）+ 广播 `m.bandSkill` |
| 兼容 | 过渡期旧面板可继续读 `m.private.command` / 发 `g.command`；**新面板不要发 `g.command`**（旧入口随时可能在 Lead 批准后移除） |

## 7. 风险与待裁决

1. `seq` 放在 `ps.command`（每次换策略不重置）：与 iso「per-player 使用计数」一致；若 Lead 要「每策略独立 seq」，
   改成 `records[effectId].seq` 即可（客户端只要求单调）。**Lead 已批：per-player，不换策略独立。**
2. `slot` 边界 0..15（本仓商店格）vs iso 0..63：本仓数据不会有更大的商店，按本仓收紧；越界由协议层
   `validateC2S` 拒绝（`bad field slot`，网线层回 `BAD_MSG`）。
3. `unlockText/unlockHint` 暂 `null`（本仓无官方解锁文案数据），如客户端需要显示文案，另开数据任务。

## 8. 实现后的实测（2026-12-06）

改动的文件：`shared/protocol.js`（`g.bandSkill` 校验 + S2C `m.bandSkill`）、`server/match/match/intents.js`、
`server/match/player/commands.js`、`server/match/bandCommands.js`（`bandSkillView` / `useBandSkill` / `seq`）、
`server/match/player/views.js`，以及新测试 `test/match/band-skill.test.js`。**没碰 `server/match/gamedata.js`。**

| 行为 | 实测 |
| --- | --- |
| 四种目标 | NO_TARGET `{}`（band_price）、COMMON_CHESS `{uid}`（band_survive）、SHOP_SLOT `{slot}`（band_transfer）、MAP_TILE `{row,col}`（band_dance） |
| 字段独占 | 给错字段 → `BAD_TARGET`（detail `target kind`）；`uid` 不在白名单 → `BAD_TARGET`；`row/col` 超出协议边界 → `validateC2S` 返回 `bad field row`（网线层 `BAD_MSG`） |
| 次数扣减 | 两个入口共用同一 `records`：band_transfer 两次 ROUND_RESET 用完后再用（无论新旧入口）→ `ALREADY`（旧入口仍 `BAD_TARGET`） |
| `m.bandSkill` | 每次成功一条广播；`seq` 1、2 单调（跨策略切换不重置），`round` 取当时回合，`target` 为 `null`/`{uid}`/`{slot}`/`{row,col}` |
| 错误码 | `exhausted→ALREADY`、`cooldown→RATE`、`funds→NO_FUNDS`、`locked/passive/specialRecruit→WRONG_PHASE`、白名单外 `BAD_TARGET` |
| 旧 `g.command` | 仍可成功并同样广播 `m.bandSkill`（过渡期） |
| 快照 | `m.private.bandSkill` 与 `m.private.command` 并行；`targets` 为 `{uids}`/`{slots}`/`{tiles}`/`{}` |
| 测试 | `node --test test/match/band-skill.test.js` → **6 / 6 pass**；`test/match/` 全量 **2022 tests / 2021 pass / 0 fail / 1 skip**（skip 为既有 pin 缓存项）；`test/match/fuzz.test.js`、`band-commands` 全绿；默认 golden 294 场景零位移（协议层不进 sim） |
