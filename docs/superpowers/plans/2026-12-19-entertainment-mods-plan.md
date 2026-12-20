# 各娱乐 Mod 模块方案（`duelx` / `overlimit` / `annihilation` / `zhajing`）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **配套整体方案：** 主体内核、官方版本轴、`shared/modes/` + `server/modes/` 契约、Lobby/GameData 拆分、渲染统一与 CI 门禁见 [2026-12-19-overall-core-architecture-plan.md](file:///e:/Workbox/projects/Stronghold-Protocol/系统/docs/superpowers/plans/2026-12-19-overall-core-architecture-plan.md)。

**Goal:** Convert each of the four entertainment play sets (`duelx`, `overlimit`, `annihilation`, `zhajing`) into an isolated, self-contained module implementing the 6-port `ModeAdapter` contract (`manifest`, `dataOverlay`, `roomRules`, `matchHooks`, `simHooks`, `clientUI`) without leaking data or branches into the official core or version directories.

**Architecture:** Each mod owns its own adapter under `server/modes/<id>/`, its own overlay data under `data/modes/<id>/` (with `data/duelx/` kept as compatibility target during transition), and its own lazy UI folder under `public/js/modes/<id>/` (or existing `public/js/ui/duelx/`). Mods never import each other and never edit core `server/lobby.js` or `server/match/gamedata.js` directly.

**Parallel Dependency Diagram:**

```mermaid
flowchart LR
  A1["整体方案 Task A1<br/>(ModeManifest + ModeAdapter 契约)"]
  A2["整体方案 Task A2<br/>(data/versions 剥离)"]
  A4["整体方案 Task A4<br/>(gamedata.js 拆分)"]
  Freeze["外部条件:<br/>炸惊并行会话停笔"]

  M1_1["Mod 1 · M1-1<br/>重建 data/duelx + 修文档引用"]
  M1_2["Mod 1 · M1-2<br/>拆 player/duel.js (可立即并行)"]
  M1_3["Mod 1 · M1-3<br/>注册 server/modes/duelx"]

  M2_1["Mod 2 · M2-1<br/>注册 server/modes/overlimit"]

  M3_1["Mod 3 · M3-1<br/>注册 annihilation + 修 P1-4"]
  M3_2["Mod 3 · M3-2<br/>P1-1/3/5 (待业主拍板)"]

  M4_1["Mod 4 · M4-1<br/>拆 jibian.js (2000 行)"]
  M4_2["Mod 4 · M4-2<br/>注册 zhajing + 迁移 data"]

  M1_2 --> M1_3
  M1_1 --> M1_3
  A1 --> M1_3
  A1 --> M2_1
  A1 --> M3_1
  A4 --> M3_1
  A2 --> M4_2
  A4 --> M4_2
  Freeze --> M4_1
  M4_1 --> M4_2
  M3_1 --> M3_2
```

**Tech Stack:** Node.js >= 22 (plain ESM, `node:test`), deterministic `server/sim/`, ESLint, `tools/check-imports.mjs`, `devtools/check-mode-isolation.mjs`, `tools/golden.mjs`.

## 并行提醒与文件互斥矩阵（执行前必看）

> [!CAUTION]
> **当前红线（禁止并发碰触）：**
> 1. `server/sim/content/jibian.js`（`00:33:23`）与 `server/match/effectsMeta.js`（`00:28:27`）正由并行炸惊修复会话写入 —— **在业主确认停笔前，禁止启动 Mod 4（`M4-1` / `M4-2`）**。
> 2. **不要在同一时刻并发运行 `tools/build-data.mjs` 与 `tools/build-duelx.mjs`**（`build-duelx` 读取 `data/config.json`）。
> 3. **共享汇合文件 `server/modes/index.js`**：四个 Mod 注册时都会往该文件加 1 行 `registerModeAdapter(...)`，请**串行合入**（或先各自建好 `server/modes/<id>/index.js`，最后统一一次注册）。

| 并行通道 | 可立即开始的任务 | 独占文件目录（零冲突） | 禁止碰触 |
|---|---|---|---|
| **通道 1（决斗）** | `M1-1`、`M1-2` | `data/duelx/*`, `server/match/player/duel*`, `server/modes/duelx/*`, `handoff/ygo-mode/reviews/gameplay-M1a.md` | `server/lobby.js`, `data/*.json`, `jibian.js`, `effectsMeta.js` |
| **通道 2（超限）** | `M2-1`（待 A1） | `server/modes/overlimit/*`, `server/match/player/overlimit.js` | 其他 mod 目录、`data/*.json` |
| **通道 3（湮灭）** | `M3-1`（待 A1/A4） | `server/modes/annihilation/*`, `server/match/invariants.js`（仅 P1-4 行）, `server/sim/battle/economy.js`（仅 `bondLayerUncapped`） | `jibian.js`, `effectsMeta.js`, `data/versions/*` |
| **通道 4（炸惊）** | ⏸ 等停笔信号 | `server/modes/zhajing/*`, `server/sim/content/jibian/*`, `data/modes/zhajing/*` | 其他 mod 目录、`server/lobby.js` |

**本机资源提醒：** 内存紧张时按**单文件/小批**串行跑 `node --test`，避免多通道同时起全量 `npm test` 或 `npm run golden`。

---

## Mod 1：`duelx`（决斗模拟 — 样板模块）

**优势：** 数据池 `data/duelx/` 已与官方隔离，自带 `createRegistry()`，最适合作为第一个完整样板模块。

### Task M1-1: Repair `data/duelx/` Drift & Stale `DESIGN §` Ref in Review Doc

**并行度：** 可立即执行（**但不要与整体方案 A2 的 `build-data` 同时跑**）。

**Files:**
- Modify: `data/duelx/*` (regenerated via `npm run build:duelx`, never hand-edited)
- Modify: `handoff/ygo-mode/reviews/gameplay-M1a.md` (fix stale `DESIGN (obsolete) §4.3` citation)
- Test: `test/duelx.test.js`

- [ ] **Step 1: Confirm current 2 drift failures**
  - Run: `node --test test/duelx.test.js`
  - Expected: FAIL on `every pool file is byte-identical to a fresh merge` and `config: everything else is the default data/config.json`.
- [ ] **Step 2: Run `npm run build:duelx` and fix `DESIGN (obsolete) §4.3` citation in `handoff/ygo-mode/reviews/gameplay-M1a.md`**
- [ ] **Step 3: Re-run `node --test test/duelx.test.js`**
  - Expected: PASS (all green).
- [ ] **Step 4: Commit**
  - `git commit -m "fix(duelx): rebuild data/duelx pool after config update"`

---

### Task M1-2: Split `server/match/player/duel.js` (2622 lines) into 7 Submodules

**并行度：** **可立即与整体方案 A1–A5 并行**（零重叠文件）。

**Files:**
- Create: `server/match/player/duel/{deck,draw,summon,grave,equipment,traps,spells}.js`
- Modify: `server/match/player/duel.js` (thin installer composing the 7 submodules in fixed order; duplicate method name throws)
- Test: `test/match/duel-deck.test.js`, `test/match/duel-draw.test.js`, `test/match/duel-summon.test.js`, `test/match/duel-combat.test.js`, `test/match/duel-determinism.test.js`, `test/match/duel-effects.test.js`, `test/match/duel-fusion.test.js`

- [ ] **Step 1: Run duel suite baseline before splitting**
- [ ] **Step 2: Extract cohesive method maps into `deck.js`, `draw.js`, `summon.js`, `grave.js`, `equipment.js`, `traps.js`, `spells.js`**
  - Note: Keep `player/{equipment,normalSpells,operatorCards,supports}.js` imports intact during this step to minimize diff surface.
- [ ] **Step 3: Re-run all 7 duel test files + `node tools/check-imports.mjs --strict`**
  - Expected: All pass; 0 import violations; `player/duel.js` < 120 lines.
- [ ] **Step 4: Commit**
  - `git commit -m "refactor(duelx): split player/duel.js into 7 cohesive submodules"`

---

### Task M1-3: Register `server/modes/duelx/index.js`

**并行度：** 依赖整体方案 **Task A1** + 本方案 **M1-1 / M1-2**。

**Files:**
- Create: `server/modes/duelx/index.js`
- Modify: `server/modes/index.js` (1-line registration — coordinate if another mod registers concurrently)
- Test: `test/duelx.test.js`, `test/lobby-duel-room.test.js`, `test/modes/host.test.js`

**Interfaces:**
- Consumes: `server/modes/contract.js`, `server/duelx/index.js` (`dataForRoom`, `loadDuelx`), `server/match/effectsMeta.js` (`createRegistry`, read-only)
- Produces: Registered `duelx` `ModeAdapter` encapsulating pool overlay, per-match registry, `locks` (`allowInfinite: false, lockVersion: true, pinVersion: 'act2autochess'`), and `clientUI` (`public/js/ui/duelx/`).

- [ ] **Step 1: Write adapter test asserting `duelx` never mutates `getData()` and rejects `setInfinite`**
- [ ] **Step 2: Implement `server/modes/duelx/index.js` and register in `server/modes/index.js`**
- [ ] **Step 3: Run `node --test test/duelx.test.js test/lobby-duel-room.test.js test/modes/host.test.js`**
- [ ] **Step 4: Commit**
  - `git commit -m "refactor(duelx): register duelx as reference ModeAdapter"`

---

## Mod 2：`overlimit`（超限模拟 — 最小叠加模块）

### Task M2-1: Register `server/modes/overlimit/index.js`

**并行度：** 依赖整体方案 **Task A1**；**可与 Mod 1（M1-2/M1-3）和整体方案 A3/A5 并行**。

**Files:**
- Create: `server/modes/overlimit/index.js`
- Modify: `server/match/player/overlimit.js` (keep thin re-export if external callers import it directly)
- Modify: `server/modes/index.js` (1-line registration)
- Test: `test/match/infinite-versions.test.js`, `test/modes/host.test.js`

**Interfaces:**
- Consumes: `server/modes/contract.js`
- Produces: `overlimit` `ModeAdapter` declaring affix overlay requirements (`relicsOverlimit`, `relicsOverlimitNegative`) and compatibility across official covenant versions.

- [ ] **Step 1: Add test in `test/modes/host.test.js` checking compatibility across all 4 covenant versions and graceful refusal when affix tables are absent**
- [ ] **Step 2: Implement `server/modes/overlimit/index.js` and register it**
- [ ] **Step 3: Run `node --test test/modes/host.test.js test/match/infinite-versions.test.js`**
- [ ] **Step 4: Commit**
  - `git commit -m "refactor(overlimit): register overlimit as pluggable ModeAdapter"`

---

## Mod 3：`annihilation`（湮灭模拟 — 蚀流与多章模块）

### Task M3-1: Register `server/modes/annihilation/index.js` & Fix Audit P1-4 (Endless 999 Layer Cap)

**并行度：** 依赖整体方案 **Task A1** + **Task A4**；可与 Mod 1 / Mod 2 并行（注意错开 `server/modes/index.js` 注册行）。

**Files:**
- Create: `server/modes/annihilation/index.js`
- Modify: `server/sim/battle/economy.js` (read `flags.bondLayerUncapped` when applying bond layers in battle)
- Modify: `server/match/invariants.js` (align layer cap check with `gd.unlimitedLayers`)
- Modify: `server/modes/index.js` (1-line registration)
- Test: `test/match/annihilation-chapters.test.js`, `test/match/annihilation-erosion.test.js`, `test/match/annihilation-mode.test.js`

- [ ] **Step 1: Add failing test for endless annihilation `e6` stacking > 999 bond layers in both prep and battle without triggering `invariants.js`**
- [ ] **Step 2: Implement `server/modes/annihilation/index.js` and wire `bondLayerUncapped` into `sim/battle/economy.js` + `invariants.js`**
- [ ] **Step 3: Run `annihilation-*` tests + `node tools/check-imports.mjs --strict`**
  - Expected: All pass (including new > 999 layer test); `annihilation-chapters` 4/4 green.
- [ ] **Step 4: Commit**
  - `git commit -m "refactor(annihilation): register adapter and uncap endless battle bond layers"`

---

### Task M3-2: Resolve Owner-Pending Annihilation Audit Items (P1-1 / P1-3 / P1-5)

**并行度：** **需业主拍板后再启动**（参考 [audit-annihilation-bugs-2026-12-18.md](file:///e:/Workbox/projects/Stronghold-Protocol/系统/handoff/audit-annihilation-bugs-2026-12-18.md)）：
- **P1-1**：关掉内容 mod 时，7 名官方干员（112 → 105）是否无条件保留？
- **P1-3**：房内是否开放 `AnnSettingsView`（接入已有 `room.setAnnMods`）还是仅建房前草稿？
- **P1-5**：`c_02` / `c_03` / `c_04` 共 6 条死装备是补里程碑发放还是从数据删除？

*(待业主定口径后补全具体断言与代码改动，不提前代拍。)*

---

## Mod 4：`zhajing`（炸惊模拟 — ⏸ 等待活跃会话停笔）

> [!WARNING]
> **冻结门控：** 确认并行炸惊修复会话不再修改 `server/sim/content/jibian.js` 和 `server/match/effectsMeta.js`（`git status` 与文件 `LastWriteTime` 连续 >= 5 分钟无变化，且当前改动已确认或提交）后，才能开始 `M4-1` 与 `M4-2`。

### Task M4-1: Split `server/sim/content/jibian.js` (2000 lines) into 5 Submodules

**Files:**
- Create: `server/sim/content/jibian/{cards,enemy,hooks,bonds,cash}.js`
- Modify: `server/sim/content/jibian.js` (thin installer composing submodules; preserve exact hook registration order — e.g. `jibian_erjiguan` **after** `layerGain` extra-layer hooks)
- Test: `test/content/jibian-cards.test.js`, `test/content/jibian-bonds.test.js`, `test/content/zj-fix-*.test.js`, `test/ui/zj-cash-items.test.js`

- [ ] **Step 1: Verify active Zhajing session is stopped and run baseline tests**
- [ ] **Step 2: Split `jibian.js` into `cards.js`, `enemy.js`, `hooks.js`, `bonds.js`, `cash.js` preserving listener order verbatim**
  - Run `node tools/sync-static-web.mjs` so `public/sim/content/jibian*` mirrors match.
- [ ] **Step 3: Re-run `jibian-*`, `zj-fix-*`, `zj-cash-items` + `node tools/check-imports.mjs --strict`**
- [ ] **Step 4: Commit**
  - `git commit -m "refactor(zhajing): split jibian.js into cards/enemy/hooks/bonds/cash"`

---

### Task M4-2: Register `server/modes/zhajing/index.js` & Move Data Overlay to `data/modes/zhajing/`

**并行度：** 依赖整体方案 **Task A2 + A4** 与本方案 **M4-1**。

**Files:**
- Create: `server/modes/zhajing/index.js`
- Modify: `server/modes/index.js` (1-line registration)
- Modify: `tools/build-data.mjs`, `tools/build-modes.mjs` (final extraction of `zhajing` records & `jibianBonds.json` out of default `data/` into `data/modes/zhajing/`)
- Test: `test/match/zhajing-economy.test.js`, `test/match/zhajing-e2e.test.js`, `test/match/zhajing-isolation.test.js`, `devtools/check-mode-isolation.mjs`, `tools/export-zhajing-numbers.mjs --check`, `tools/golden.mjs`

- [ ] **Step 1: Register `server/modes/zhajing/index.js` wrapping economy (`leftoverFundsKept`, `interest`), `enemyResMul` (additive), enemy scale, and `jibian` hooks**
- [ ] **Step 2: Move `zhajing` data overlay out of default `data/` into `data/modes/zhajing/` via `tools/build-modes.mjs`**
- [ ] **Step 3: Sync & verify (`sync-static-web`, `export-zhajing-numbers --check`, `check-mode-isolation`, `golden` 294/294)**
- [ ] **Step 4: Commit**
  - `git commit -m "refactor(zhajing): register adapter and isolate zhajing overlay in data/modes/zhajing"`

---

## 最终合入与验收顺序（汇总）

1. **第一批（可立即启动，互不冲突）：** 整体方案 `A1` + `A5`（渲染） ∥ Mod 方案 `M1-2`（拆 `duel.js`）
2. **第二批（`A1` 冻结后）：** 整体方案 `A2` + `A3` + `A4` ∥ Mod 方案 `M1-1`（待 `A2` 跑完）/ `M2-1`
3. **第三批（`A1`+`A4` 完，且炸惊确认停笔后）：** Mod 方案 `M1-3` → `M3-1` → `M4-1` → `M4-2`（`server/modes/index.js` 逐个合入）
4. **收尾：** 整体方案 `A6`（CI 边界 `--strict` + 文档同步 + `golden` 294/294 全绿）
