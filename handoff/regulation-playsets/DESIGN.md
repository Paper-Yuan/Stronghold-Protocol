# 三玩法在第三期（规程 act3autochess@V3_1_1）下的适配 — 设计

- 任务：task-15（后端 / 数据 / 引擎；前端 task-16 归 M4）
- 分支：`feature/regulation-connect`，0.4.2-Yuan；日期 2026-12-06
- 状态：**设计稿，待 Lead 确认后实现**。本文件 §0–§8 是事实与方案，§9 是需要裁决的问题。

## 0. 结论（TL;DR）

1. 三个玩法在 act3 下缺的东西**各不相同**，不该用同一把钥匙开：
   - **超限**：缺的只是「进哪一局」的映射（`mode_single_abyss` / `mode_multi_abyss` 这两个 id 在规程里不存在）与几处硬编码；数据表（`relicsOverlimit*`、`inf` 覆盖块、超限装备）act3 目录**已经**或**可以由脚本补齐**。→ 引擎小改 + 数据门控放开即可，无新内容表。
   - **炸惊 / 湮灭**：缺的是**整套玩法内容**（记录、惊变池、藏品表、模式回合表）与**一张能跑的 act3 回合表**。→ 需要为 act3 生成独立的玩法内容，回合表按 act3 官方关卡重写（方案 B+A 的组合）。
2. 推荐路线：**B（为 act3 单独提供玩法内容）为主干，A（用 act3 官方关卡/盟约映射重写回合表）为内容里「回合/地图/领袖/盟约」四张子表的做法，C（只允许子集）作为构建期的兜底与显式降级**。理由见 §3。
3. 模式 id 与 act3 26 个官方模式**不冲突**：`mode_single_annihilation` / `mode_multi_annihilation` / `mode_single_zhajing` / `mode_multi_zhajing` 四个 id 在 act3 的 `config.modes` 里不存在，可原样并存（与默认版同 id，前端/协议/引擎零改动）。超限不是 mode id，是房间模式 `solo_infinite` / `coop_infinite`，对局跑的是**版本自己的**绝境模式 id。
4. 门控：`OURS_PLAY_SETS` 的语义从「非规程才有玩法」改成「**该版本 profile 是否带玩法包**」；`offered()` 的 regulation 封锁撤掉，改成「版本数据里有该玩法的模式对象才提供」（数据驱动，而不是按 family 判）。
5. 盟约四期（默认版）**数据与 golden 零位移**：所有改动都在 `PROFILE.layout === 'regulation'` 分支或新增文件里；act3 目录新增 4 个 JSON（见 §5），其哈希会移动（这是预期的、要归因的）。

## 1. 现状（代码事实，2026-12-06 读）

### 1.1 门控点

| 位置 | 现行为 | 备注 |
| --- | --- | --- |
| `tools/build-data.mjs:154` `OURS_PLAY_SETS` | `PROFILE.layout !== 'regulation'`；为 false 时：不并入 15/17 的模式、不并入 18/19 炸惊内容与惊变池、不并入 22 超限盟约覆盖块与 25 超限装备 | `relicsOverlimit*.json` 不受此门控（固定文件集） |
| `build-data.mjs:4659–4754` `IS_DEFAULT` | 炸惊内容、湮灭 mod、炸惊默认装配、湮灭藏品表（`files.relics`）只在默认版并入 | 这是 act3 缺内容表的直接原因 |
| `server/lobby.js:1869` `offered()` | `isInfiniteMode(mode) && family === 'regulation'` ⇒ `[]` | 覆盖 create / setDifficulty / ladderMode 三路 |
| `server/lobby.js:1094` `playSetVersion()` | ZHAJING / ANNIHILATION ⇒ `DEFAULT_VERSION` | 房间版本被玩法**钉死**在默认版 |
| `server/lobby.js:473` `Room.versionLocked` | 玩法房恒锁版本 | — |

### 1.2 act3 数据目录里有什么 / 没什么

`data/versions/act3autochess-v3_1_1/` 共 18 个 JSON：`backups bands bonds chess choices config effects enemies factions garrisons items relicsOverlimit relicsOverlimitNegative stages tokens tuning waves`。

| 玩法需要的表 | act3 现状 | 说明 |
| --- | --- | --- |
| `config.modes.mode_{single,multi}_{annihilation,zhajing}` | ✗ | 被 `OURS_PLAY_SETS` 挡掉 |
| 炸惊 chess / garrisons / bonds / items / bands 记录（`zhajing:true` / `zjOnly` / `zj` 块） | ✗ | 只在 `IS_DEFAULT` 并入 |
| `jibianBonds.json`（惊变羁绊 18 条） | ✗ | 同上 |
| `relics.json`（湮灭藏品 87 条） | ✗ | `IS_DEFAULT && annihilationRelics` 才写 |
| `zjDefaultLoadout.json`（炸惊默认装配） | ✗ | 同上；且它引用的棋位是盟约干员 id |
| `relicsOverlimit.json` / `relicsOverlimitNegative.json` | ✓（已有，内容同默认版） | 固定文件集，规程局读不到只因 `offered()` 挡 |
| 22 超限盟约 `inf` 覆盖块 | ✗ | `OURS_PLAY_SETS && overlimitBonds` |
| 25 超限装备（词条要发放的装备） | ✗ | 同上 |

### 1.3 逐玩法「在 act3 下缺什么」

#### 超限 overlimit（房间模式 `solo_infinite` / `coop_infinite`，对局 = 绝境）

| 缺什么 | 证据 | 影响 |
| --- | --- | --- |
| 绝境 mode id | 规程单人绝境是 `mode_single_15..20`，**没有** `mode_single_abyss`；同盟有 `mode_multi_abyss` | `modeIdFor('solo_infinite','ABYSS')` 给 `mode_single_abyss` ⇒ `GameData.mode = {}`，整局没有回合表 |
| R1–R15 数值表 | `gamedata.js:1391 overlimitEnemyScale()` 硬编码 `mode_single_abyss` / `mode_multi_abyss` | 单人超限 R1–R15 退回本模式 `enemyScale`（空）⇒ ×1 |
| leader 巡逻模板 | `infiniteWaves.js:92 bossTemplateOf` 读 `bosses.json templates[modeId]`，`modeId` 为 `mode_single_abyss` 时查不到 | R20+ 首领走地面路径进蓝门（业主 2026-11-03 报过的同类 bug 复现） |
| 版本内含自编 / 装备手牌 | 规程 `config.version.rules = { equipHand, bondDraw:'regulation' }`，`diyBringLimits {5:2,6:2}` | 超限目前**没有任何**规程特有规则的分支，需逐条核对（§4.3） |
| `inf` 盟约覆盖块 / 超限装备 | 见 1.2 | `GameData.relicsOverlimit` 有表但 `applyOverlimitItems` 没跑 ⇒ 词条「发放装备」类兑现不了 |

#### 炸惊 zhajing（`mode_{single,multi}_zhajing`，difficulty `ZHAJING`）

| 缺什么 | 证据 | 影响 |
| --- | --- | --- |
| 回合表（rounds 15 行） | research 17 的 rounds 模板全为 `act1autochess_01..07 / h01..h06 / h07_01..h07_07 / h08_01..03`（含 `_s` 变体） | act3 `waves.json` 只有 `act3autochess_01..07`、`h07_*`/`h08_*` 的 `_s` 形态与 escaped；23 个模板里 **19 个不存在** ⇒ 生成期 100+ integrity error 的主因 |
| 地图表（stages） | 8 张盟约地图 `act1autochess_m0x / act2autochess_m0x` | act3 只有 `act3autochess_m02..m06, m09..m12`（9 张可玩）+ escaped |
| 盟约表（activeBondIds 27 条） | 含 `lateranoShip egirShip kazimierzShip skillfulShip miraShip investShip raidShip soloShip suntShip suiShip penguinShip physicianShip seesShip mujicaShip` | act3 只加载 26 个盟约，其中 13 个在 act3 不存在；`bondZjOverrides`（21 条）按 bondId 打覆盖，缺 id 直接 throw |
| 炸惊棋（`chess_zj_*` + 盟约干员的 `zhajing:true` 副本） | 18 号文件的棋子记录按盟约干员 id 建（`chess_char_N_M`） | act3 的 `chess.json` 是 155 棋 / 310 记录的另一套 id 池；同一 `charId` 在 act3 可能有不同 tier / 记录数 ⇒ 不能原样 mergeMap（会 collides 或错位） |
| 惊变池（19 号 99+21 卡） | 卡面引用棋 id / 装备 id | 同上 |
| 默认装配表 `zjDefaultLoadout.json` | 按棋位校验「能装配的棋子位」 | act3 无此文件 ⇒ 装配面板空 |
| 禁用规则 | 规程 `bondDraw:'regulation'`（solo 二选一核心组、multi 灰半数）；炸惊自带 bans 表 `{core:3,addon:4}` | 两套规则在炸惊房里谁优先需要定 |

#### 湮灭 annihilation（`mode_{single,multi}_annihilation`，difficulty `ANNIHILATION`）

| 缺什么 | 证据 | 影响 |
| --- | --- | --- |
| 回合表（20 行） | 同炸惊，模板全为盟约关卡 | 同上 |
| 地图表 | 8 张盟约地图（m01 含在内） | 同上 |
| 盟约表（23 条） | 含 `lateranoShip` | act3 无 ⇒ `seasonBonds` 会 warn 并剔除（可接受）或 throw |
| 藏品表 `relics.json` | `relics.js:205` 读 `gd.raw.relics`，缺失 ⇒ 藏品系统静默空转 | 这是**玩法核心**，不是可降级项 |
| 两条内容 mod 的 26 名干员 / 2 个新盟约 | 20 号文件按 `chess[id].annihilation:true` 并入，`rhodesShip`/`kazdelShip` 是新盟约 id | 记录本身可并入 act3（id 不冲突），但它们的技能/召唤物引用需逐条 validate |
| 蚀流档位表 / 隐藏核心 | `generation {specialEnemyNum:4, maxLevelCnt:20}`、`hiddenCore.difficulties` 含 ANNIHILATION | 规程 `factions.generation` 结构不同（多 `specialEnemyNumSingle` 等），合并 `{...base,...over}` 可能够，需实测 |
| `bossBloodPoints` | research 15 顶层按 bossId 给 ANNIHILATION 血点 | act3 boss 池 16 个，id 集合不同 ⇒ 缺档的 leader 退回 HARD 档 |

## 2. 方案 A / B / C

### A. 用 act3 官方关卡 / 盟约映射重写玩法回合表
把 research 15/17 的 rounds / stages / activeBondIds / bossBloodPoints **按一张映射表**改写到 act3 的 id 空间（例如 `act1autochess_03 → act3autochess_03`，`act2autochess_m02 → act3autochess_m05`），其它数值不动。

- 优：改动面最小；玩法数值曲线（炸惊 economy、湮灭 enemyScale 公式、spPhaseKinds）原样保留；一局仍是 15 / 20 回合。
- 劣：映射是**人定的**（哪张盟约地图对应哪张规程地图没有官方依据，只能 `[ASSUMED]`）；盟约 id 不做一对一（`lateranoShip` 在 act3 无对应），只能剔除或换绑；炸惊棋池是按盟约干员建的那一套，A 不解决它。

### B. 为 act3 单独提供玩法内容表
在 `docs/research/versions/act3autochess-v3_1_1/` 下放一套玩法 research（15/16/17/18/19/20/21/22/25 的 act3 版），`loadResearch` 的「版本自己的副本优先」规则（`build-data.mjs:348`）已经支持这一点，`IS_DEFAULT` 门控改成「该版本有玩法 research 就并入」。

- 优：来源清楚、可逐条归因；不污染默认版；炸惊棋池可以为 act3 重新选（按 act3 的 155 棋）；与 isomerpoi 的「玩法包随版本走」是同一思路。
- 劣：工作量最大（要产出 act3 版 15/17/18/19/20/21 六份内容）；两套内容会漂移。

### C. act3 下只允许子集
act3 只放开超限（引擎小改），炸惊 / 湮灭继续 `[]`。

- 优：零风险、零新内容。
- 劣：不满足业主裁决（三个玩法都要能玩）。只能作为**分阶段交付的第一阶段**或构建失败时的显式降级。

### 取舍

**主干 = B，回合表 / 地图 / 盟约 / 领袖四张子表用 A 的映射法生成，C 作为兜底。** 具体：

- 超限：A 都不需要，只需引擎把「绝境 mode id」从硬编码改为「版本里 difficulty === ABYSS 且同队型的**第一个**官方模式」（§4.1）。
- 炸惊 / 湮灭：
  1. **模式回合表**：不手写映射，而是在 `buildConfig` 里由 act3 **官方模式派生**——炸惊取 `mode_single_1` / `mode_multi_normal` 的 rounds 为骨架（15 行、act3 模板），再把 research 17 的玩法字段（`spPhaseKinds`、`combatTimeLimit` 的 65s、`isSpPrepare` 标记、`economy`、`rewardOffer`、`expressPool` …）叠上去；湮灭取同骨架并按 research 15 的规则把 19/20 设为 boss/hidden 对（act3 官方 15 回合无 hidden，故湮灭的 R16–R20 用 R14–R18 的关卡循环——这正是 `roundCfg` 的既有逻辑）。这样**不引入任何 act1/act2 id**，映射只有「第 r 回合用官方第 r 回合的关卡」这一条，可归因。
  2. **地图表**：直接取 act3 该队型绝境模式的 `stages`（9 张），不再引用盟约 8 张。
  3. **盟约表**：`activeBondIds` 取 act3 该模式的 active 列表（18 条）+ 玩法新增盟约（湮灭 `rhodesShip`/`kazdelShip`、炸惊 5 个 `zjOnly`），不再出现 `lateranoShip`。
  4. **炸惊棋池**：18 号文件的 `chess` 分两类——`chess_zj_*`（玩法原创，id 不冲突，原样并入）与盟约干员的 `zhajing:true` 副本（**按 act3 是否有同一 `charId` 决定**：有则并入、无则丢弃并 warn 计数）。这样不会 collides，且丢失是显式的。
  5. **藏品表**：16 号文件原样作为 act3 的 `relics.json`（藏品效果只引用盟约 id 的那几条需逐条核对，缺的 `[ASSUMED]` 改为 act3 对应或剔除）。
  6. **默认装配**：21 号文件按 act3 棋位重新校验，不合格的位留空（`buildZhajingDefaultLoadout` 已有逐位校验，只需放宽为 warn）。

## 3. 模式 id 与 act3 26 个官方模式共存

- act3 `config.modes` 26 个官方 id：`mode_training_2`、`mode_multi_{funny,normal,hard,abyss}`、`mode_single_funny`（极速，FAST）、`mode_single_1..20`。
- 玩法四个 id `mode_{single,multi}_{annihilation,zhajing}` 与它们**无交集**，且 `build-data.mjs:3747/3759` 本来就有「collides with an official mode ⇒ throw」的护栏。
- `server/versions.js modeInfoOf` 把 SINGLE/MULTI 都算进 `modesOf` ⇒ act3 的 `modesOf('solo')` 会**多出** `mode_single_annihilation` / `mode_single_zhajing`，使 `laddered()` 为真（本来就真）且 `offered()` 的难度集仍只看 `DIFFICULTIES` 成员（ANNIHILATION/ZHAJING 不是成员）⇒ **官方难度列表不变**。但 `ladderMode()` 的 `list.find(m => m.id === asked)` 会接受玩法 id，需在 `versionModes` 层过滤掉玩法模式（见 §4.4）。
- 超限不是 mode id：`solo_infinite` / `coop_infinite` 只是房间模式，对局 modeId 由 `modeIdFor(baseRoomMode, 'ABYSS')` 给。规程下需改为版本自己的绝境 id（§4.1）。

## 4. 改动清单（设计层面，待确认后落地）

### 4.1 引擎（server/match、server/sim 不动 sim）

1. `gamedata.js overlimitEnemyScale()`：改为「同队型、`difficulty === OVERLIMIT_DIFFICULTY` 的官方模式里 sortId 最小者」，找不到再退回硬编码 id。盟约四期两个 id 仍命中，行为零位移。
2. 新增 `GameData.abyssModeId`（或 `overlimitBaseModeId`），lobby 的 `startMatch` 在 `isInfiniteMode(room.mode)` 时用它替代 `modeIdFor`。盟约下它恒等于 `mode_single_abyss` / `mode_multi_abyss`（零位移）。
3. `infiniteWaves.bossTemplateOf`：`templates[modeId]` 查不到时，增加「同队型任一官方模式的模板」一级回退（现有回退是「全部波次里带该 leader 的」）。act3 的 `bosses.json templates` 键是 `mode_multi_abyss` / `mode_single_20` 等，单人超限的 modeId 若是 `mode_single_20` 就直接命中。
4. 规程特有规则在超限下的核对（实现期逐条、结论写回本文 §9）：`equipHand`（装备独立 5 格手牌）、`diyBringLimits`、`bondDraw:'regulation'`、`regulationLayers`（noStack 无隐藏层数）、`finalAssault.layerGainsEnabled`、`soloTimed=false`。原则：**超限在规程下 = 规程绝境 + 超限叠加**，规程规则照常生效，超限只叠 R16+ 与词条/时间/资金三加成。

### 4.2 数据生成（tools/build-data.mjs，禁手改 data）

- `OURS_PLAY_SETS`：改为 `PROFILE.layout !== 'regulation' || !!PROFILE.playSets`（profile 开关，默认关）。act3 profile 打开 `playSets: true`。
- `IS_DEFAULT && …` 五处改为 `OURS_PLAY_SETS && …`，并对 act3 加「派生 / 过滤」步骤：
  - 15/17 的模式对象：在 act3 下走 **§2 取舍 1–3 的派生**（新函数 `derivePlaySetMode(officialMode, researchMode, kind)`），而不是直接 `modes[modeId] = m`。
  - 18 的 `chess`：`chess_zj_*` 原样；其余按 `charId` 在本版本 chess 里存在与否过滤（丢的进 build report）。
  - 18 的 `bondZjOverrides`：目标 bondId 不存在 ⇒ 丢弃 + warn（现在是 throw）。
  - 16 → `files.relics`、21 → `zjDefaultLoadout.json`、`jibianBonds.json`：为 act3 也写；**这三个文件要加进 `VERSION_DATA_FILES` 的可选集**（否则 versions.js 的 `missing` 检查会把 act3 整个禁用）。
  - 22 / 25：`OURS_PLAY_SETS` 放开后自动并入；`applyOverlimitBonds` 的 `versionData` 分支已是「追加到该版本自己的正文后」，act3 可直接复用。
- 构建期新增护栏：act3 构建后断言 ①四个玩法模式的每个 `rounds[r].template / bossTemplates[*]` 与 `stages[*]` 都在本版本 `waves / stages` 里；②`activeBondIds ⊆ bonds`；③`relics.json` 存在且 entries > 0。命中即 integrity error。
- 重新生成：`node tools/build-data.mjs --version act3autochess@V3_1_1`（只动 act3 目录）；默认版**不重跑**，保证零位移（可用 `--check` 或对比哈希验证）。

### 4.3 lobby（server/lobby.js）

- `offered()`：删掉 regulation 封锁，改为 `if (isInfiniteMode(mode) && !this.playSetAvailable(v, 'overlimit')) return []`，其中 `playSetAvailable` = 版本数据 `config.modes` 里有绝境（同队型）且 `relicsOverlimit` 表在。
- ZHAJING / ANNIHILATION 建房：`create()` 里 `playSetVersion(difficulty)` 不再恒返回 `DEFAULT_VERSION`，而是 `askedVersion ?? defaultVersion()` **且要求该版本 `config.modes` 有对应玩法模式**，否则 `VERSION_UNSUPPORTED`。`versionLocked` 语义改为「锁在**建房时选定的**版本」。
- `versionModes()` / `modesOf`：过滤掉 `ANNIHILATION` / `ZHAJING` 难度的模式，避免它们进 ladder 列表与 welcome。
- `fallbackDifficulty`、`setBans`（读 `config.bans[ZHAJING]`）、`setErosion`、`annMods`：act3 数据里都有对应键（由派生写入），无需改逻辑。

### 4.4 server/versions.js、server/data.js

- `VERSION_DATA_FILES`：把 `relics`、`jibianBonds`、`zjDefaultLoadout` 列为**可选**（单独一个 `OPTIONAL_VERSION_DATA_FILES`，缺失只 warn 一次，不禁用版本）。
- `modeInfoOf`：排除 difficulty 为 ANNIHILATION / ZHAJING 的模式（它们不进官方 ladder / welcome 的 modes）。

## 5. 数据生成路径与产物

| 文件 | 来源 | act3 新增? |
| --- | --- | --- |
| `config.json` 的 4 个玩法模式 | research 15/17 + act3 官方骨架派生 | 是（config 变） |
| `chess.json` / `bonds.json` / `items.json` / `bands.json` / `garrisons.json` 的玩法记录 | research 18/20/22/25 过滤并入 | 是 |
| `jibianBonds.json` | research 18 `.jibianBonds` | **新文件** |
| `relics.json` | research 16 | **新文件** |
| `zjDefaultLoadout.json` | research 21 重新校验 | **新文件** |
| `relicsOverlimit*.json` | 已有 | 否 |

act3 目录由 18 → 21 个 JSON；`cs` 哈希移动（预期）。

## 6. golden

- 默认版（盟约四期）：不改 `tools/build-data.mjs` 的默认分支输出 ⇒ `data/` 字节不变 ⇒ `test/golden/*.json` **零位移**。实现后用 `node tools/build-data.mjs --version act2autochess --out <tmp>` 再 diff 哈希证明。
- act3 语料：现有 golden 没有 act3 场景；本任务**不新增** golden 场景（玩法在 act3 的数值未定稿，先不固化）。如 Lead 要求，另开任务，归因写法：「act3 × 超限/炸惊/湮灭 首批固化，来源 = 本设计 §2 派生规则」。

## 7. isomerpoi guicheng-engine 参考

- 它有 `v3_1 / v3_1f / v3_1u` 三套规程数据（`tmp/iso-server/data/versions/`），每套仍是 26 个官方模式，**没有**把炸惊/湮灭并进 `config.modes`；`packs/` 只有 README（lang 类型）。所谓「玩法包」在其数据里并不体现为版本内模式。
- 可借鉴：`randomMode.js` 的「按版本派生随机池」思路；不搬其数据或引擎。

## 8. 前端契约（给 M4 / task-16）

- 建房入口不变：`room.create { mode, difficulty: 'ZHAJING' | 'ANNIHILATION', version, erosion?, annMods? }`；超限仍是 `room.setInfinite { on }`。act3 下这些调用不再被 `VERSION_UNSUPPORTED` 拒绝。
- `room.state`：玩法房继续带 `version` + `versionLocked:true`，`version` 现在可能是 `act3autochess@V3_1_1`。前端**不要**把 `versionLocked` 等同于「默认版」。
- `welcome.versions[]` 每项建议新增 `playSets: ['overlimit','zhajing','annihilation']`（由 `config.modes` 推导），前端据此决定拓展模式入口在当前版本下是否可点；没有该字段的旧服务端按「仅默认版有炸惊/湮灭、仅盟约有超限」旧行为。
- 玩法内字段（`sp.cards kind:'overlimit'`、`zjLoadout`、`annLoadout`、`relics`、`jibian`、`forge`、`erosion`）形状不变。
- i18n：本任务不新增接口字符串。

## 9. 需要 Lead 裁决的问题

1. **炸惊在 act3 的回合骨架**：取 `mode_single_1`（14 回合）/ `mode_multi_normal`（15 回合）还是保持 15 回合（单人补 R15 = 官方 R14 关卡）？建议：**保持 15 回合**，单人 R15 用 `mode_single_20` 的 R15（绝境 leader 关）以保留炸惊的 hidden 终局。
2. **盟约干员的炸惊副本**：act3 没有该 `charId` 时丢弃（建议）还是保留记录但 `visible:false` 不进池？
3. **湮灭藏品**：16 号文件里引用 `lateranoShip` 等 act3 不存在盟约的条目，剔除还是换绑？建议剔除并在 build report 列出。
4. **炸惊禁用规则**：act3 下沿用炸惊自己的 `{core:3, addon:4}` 还是走规程 `bondDraw:'regulation'`？建议沿用炸惊自己的（玩法包优先），并在 gamedata 的 `regulationBondDraw` 读处加 `!gd.zhajing`。
5. **welcome.versions[].playSets** 是否纳入本任务（server 侧一并改，前端 task-16 消费）？建议纳入。
6. **分阶段**：是否接受先交「超限 + 湮灭」再交炸惊（炸惊内容表最重）？建议一次交齐，但测试分组跑。

## 10. 测试计划（一次一组）

| 组 | 文件 | 覆盖 |
| --- | --- | --- |
| T1 | `test/playsets-act3.test.js`（新） | 引擎：abyssModeIdOf 盟约零位移 / 规程派生；数据：4 模式引用闭合、三张玩法表；大厅：offered / playSets / 版本锁 / 无玩法包版本回退 |
| T2 | `test/match/playsets-act3-e2e.test.js`（新） | 规程真实 Match × 三玩法：CUSTOM_CHECK → prep → 战斗 → 结算，0 拒绝 / 0 reportError |
| T3 | 既有套件回归 | infinite-room / overlimit-versions / extension-version-lock / zhajing-e2e / annihilation-mods-isolation / data-versions |
| T4 | `node tools/golden.mjs` | 294 场景零位移 |
| T5 | 默认版重建逐字节 diff | `build-data --out <tmp>` 对 `data/` 哈希相同 |

## 11. 实施记录（2026-12-06，Lead 批 §9 六条后落地）

### 11.1 实现与设计的差异（按裁决落地时的取舍）

| 点 | 设计稿 | 落地 | 原因 |
| --- | --- | --- | --- |
| 湮灭 mod 干员 | 按 charId 过滤 | `chess_zj_*` 与 `chess_char_9_*`（玩法原创 id）**不过滤**，整条带入 | 它们是 mod 自带的整条干员，不依赖官方棋；只过滤「盟约干员的玩法副本」（`chess_chen3_*` 丢弃 2 条） |
| 替身（backup） | 未提 | mod 记录引用的替身不在本版本时按**同职业**重绑（`char_605_cmedic` → `char_613_acmedc`，闪灵 / 凯尔希 4 条）[ASSUMED：两季「预备干员-<职业>」同一角色]；PRESET 记录（替身=自己，红豆等）不动 | 规程的替身表是另一套单位 |
| 官方特质 | 未提 | mod 整条带来的干员引用的**官方**特质（红豆 `garrison_04_a/b`「购买价格为 1」）随干员带入，owners 改写 | 本版本没有这名干员，特质表里也没有它 |
| 炸惊棋的盟约 | 未提 | 记录 `bonds` 里本版本没有的盟约被剔掉（22 条含 `lateranoShip`） | 否则 validateReferences 报 22 条 |
| 炸惊召唤物 | 未提 | 7 个 `backupTokens` 在规程 `tokens.json` 已有官方记录 ⇒ **不并入**（不遮官方记录） | 与默认版同一条纪律 |
| 湮灭机变轮 | 骨架 | `isSpPrepare` 按玩法自己的 `spRounds`（R3/9/11/13/15/17），不抄骨架的 R6/R9 | `applyAnnihilationMods` 的 schedule 校验 |
| `bans` | 叠加 | 规程 profile 的 `config.bans` 整表覆盖 ⇒ 显式叠 `ANNIHILATION`/`ZHAJING` 两档 | Lead §9-4 |
| 超限 modeId | lobby 建 Match 前算 | `lobby.infiniteModeId(v, mode, difficulty)`：版本 config 没有惯常 id 才派生；默认版直接回惯常答案 | 盟约零位移 |
| 玩法房版本锁 | 「锁在建房时选定的版本」 | `playSetVersion(version, difficulty)`：该版本有玩法 ⇒ 锁它，否则回默认版；`create()` 里玩法难度**不走规程 ladder 分支**（否则被降到规程等级1） | Lead 补充约束「大厅默认已是规程」 |

### 11.2 产物

- act3 目录 18 → 21 JSON，8.61 MB；`cs` 哈希移动（预期）。
- `tools/versions/act3autochess-v3_1_1.mjs`：`playSets: true`，`expect` 26/61/7MB → 33/63/10MB。
- `server/data.js`：`OPTIONAL_PLAY_SET_FILES`（`relics` / `jibianBonds` / `zjDefaultLoadout`，不禁用版本）。
- `server/versions.js`：`playSetsOf(config, data)` 导出；`modeInfoOf` 过滤玩法难度；`welcome.versions[].playSets`。
- `server/lobby.js`：`offered()` 数据驱动（`overlimitIn`）、`playSetIn` / `playSetVersion(version, difficulty)`、`infiniteModeId`、create 的 ladder 分支跳过玩法。
- `server/match/gamedata.js`：`abyssModeIdOf` 导出 + `GameData.abyssModeId`；`overlimitEnemyScale` 改读它。
- `tools/playsets-data.mjs`（新）：`derivePlaySetMode` / `adaptPlaySetContent` / `checkPlaySetModes` / `filterPlaySetChess` / `filterBondOverrides` / `rebindBondMembers`。

### 11.3 验证结果

- `test/playsets-act3.test.js` 9/9；`test/match/playsets-act3-e2e.test.js` 3/3。
- 回归：infinite-room 5/5、overlimit-versions 7/7（act3 inf 期望 6→7）、extension-version-lock 7/7、zhajing-e2e 13/13、annihilation-mods-isolation 21/21、data-versions 21/21（6 skip 无缓存）。
- golden：294 场景全 match（零位移）。默认版重建逐字节 = `data/`（0 diff）。
- eslint（我改的 10 个文件）：0 error。

### 11.4 补丁（2026-12-06 10:20，integration 复核）

`offered()` / `overlimitIn` 初版要求「同队型绝境」，**无意收紧**了盟约赛季版本（V2_1 / act1 / V1_1 没有绝境 ⇒ 超限房被拒）。
已改回 2026-11-02 口径：带两张词条表即可开，对局跑 `fallbackDifficulty` 降到的难度，`infiniteModeId` 退回 `modeIdFor`。
`playSetsOf` 同样去前置 ⇒ 三个赛季版本 `playSets = ['overlimit']`（之前错报 `[]`）。
回归断言：`test/playsets-act3.test.js`「赛季版本 offered 三档 + playSets=['overlimit']」。

### 11.5 遗留

1. `test/ui/sweep.test.js:257` 的 `EXPECT_VERSION_INF['act3autochess-v3_1_1']: 0` 应改 7 —— 在 `test/ui`（M4 范围），**未动**，已通知 Lead。
2. `versions-keying` / `version-assets` 若钉了 act3 文件数 / 体积，需随 21 文件 / 8.61 MB 对齐（本次未跑这两组）。
3. 规程下超限的「规程特有规则核对」（equipHand / diyBringLimits / regulationLayers / finalAssault.layerGainsEnabled）在 e2e 走通，但**没有逐条数值断言**；如需要另开具名测试。
4. 炸惊 `chess_zj_*` 的 22 条盟约剔除让它们少一个盟约计数（拉特兰在规程本来就不存在），玩法面影响未评估。
5. act3 的 golden 语料本任务未新增（设计 §6）。
