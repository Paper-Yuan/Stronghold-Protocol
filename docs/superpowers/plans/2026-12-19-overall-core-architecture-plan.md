# 整体设计方案（主体内核 + 官方版本轴 + 公共契约 + 渲染统一）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **配套拆分方案：** 各娱乐玩法模块的独立接入计划见 [2026-12-19-entertainment-mods-plan.md](file:///e:/Workbox/projects/Stronghold-Protocol/系统/docs/superpowers/plans/2026-12-19-entertainment-mods-plan.md)（两者通过 `shared/modes/` + `server/modes/contract.js` 两个稳定契约解耦）。

**Goal:** Keep the official vanilla game as a pure, deterministic core with official versions (`act1`, `act1@V1_1`, `act2`, `act2@V2_1`, `act3@V3_1_1`) switched strictly inside it, and provide the uniform contracts, clean data axis, split core hosts, unified renderer, and CI gates that all entertainment mod modules plug into.

**Architecture:** Establish a single source of truth `shared/modes/` (`ModeManifest` + `ModeRegistry`) and `server/modes/` (`ModeAdapter` contract + host). Isolate `tools/build-data.mjs` so `data/versions/*` carry zero play-set data or rows. Decompose oversized core hosts (`server/lobby.js` 3412 lines, `server/match/gamedata.js` 1650 lines) via the repository's existing constructor-plus-folder prototype pattern, and collapse the duplicated `public/js/render/` (85 files) and `public/js/render-guicheng/` (88 files, 80 shared filenames) behind a `ThemeSlot` strategy.

**Architecture Diagram:**

```mermaid
flowchart TB
  subgraph Client["客户端壳层 (public/)"]
    Shell["通用壳层 (title / lobby / room / game)"]
    RenderCore["共享渲染内核 (Pixi / Spine / VFX)"]
    ThemeSlot["版本 ThemeSlot (covenant / regulation)"]
    ExtUI["Mode UI 插槽 (由 Mod 方案填充)"]
  end

  subgraph Core["L0 · 原版主体内核 (本方案负责)"]
    Net["协议与拆分后 Lobby (server/lobby/*)"]
    Host["Match / PlayerState / Pool / Results"]
    GD["拆分后 GameData (server/match/gamedata/*)"]
    Sim["确定性战斗内核 (server/sim/Battle)"]
    ModeHost["ModeAdapter 宿主 (server/modes/*)"]
  end

  subgraph Versions["L1 · 官方版本轴 (本方案负责 · 纯官方)"]
    VReg["VersionRegistry (shared/versions.js + server/versions.js)"]
    V1["act1 / act1@V1_1"]
    V2["act2 (默认) / act2@V2_1"]
    V3["act3@V3_1_1 (规程)"]
    VReg --> V1
    VReg --> V2
    VReg --> V3
  end

  Mods["L2/L3 · 娱乐 Mod 模块 (见 entertainment-mods-plan.md)"]

  Shell --> Net
  RenderCore --> ThemeSlot
  VReg -. "theme id" .-> ThemeSlot
  VReg -->|"pure baseData + cs hash"| Host
  Host --> GD
  Host --> Sim
  Host --> ModeHost
  Sim --> ModeHost
  Mods -->|"实现 ModeAdapter 6 个插口"| ModeHost
  Mods -. "提供 clientUI 清单" .-> ExtUI
  ExtUI --> Shell
```

**Tech Stack:** Node.js >= 22 (plain ESM, `node:http`, `ws`, `node:test`), browser native ES modules (Preact + htm, PixiJS, pixi-spine, three.js), ESLint, `tools/check-imports.mjs`, `devtools/check-mode-isolation.mjs`, `tools/golden.mjs`.

**Spec:** Owner architectural direction (2026-12-19): 原版主体 + 版本内切 + 娱乐玩法模块化接入；拆分为「整体设计」与「各 mod」两份并行可控方案。

## 并行协作提醒（务必先读）

> [!CAUTION]
> **当前活跃写入冲突区：** `server/sim/content/jibian.js`（`00:33:23`）和 `server/match/effectsMeta.js`（`00:28:27`）正由并行炸惊修复会话修改。**本方案全程禁止修改这两个文件**（`server/modes/` 仅只读 import `createRegistry`）。

| 资源 / 文件 | 归属方案 | 并行规则 |
|---|---|---|
| `shared/modes/*`, `shared/constants.js`, `server/modes/{contract,index}.js` | **本方案独占** | **最先落地并冻结接口**；Mod 方案 Task M1-3 / M2-1 / M3-1 / M4-2 依赖此契约 |
| `server/lobby.js`, `server/lobby/*`, `server/match/Match.js` | **本方案独占** | Mod 方案不得直接编辑 `lobby.js`；所有锁逻辑通过 `ModeManifest.locks` 声明 |
| `server/match/gamedata.js`, `server/match/gamedata/*` | **本方案独占** | Task A4 拆完后再做 `zhajing` / `annihilation` 最终钩子迁移 |
| `tools/build-data.mjs`, `data/versions/*`, `tools/build-modes.mjs` | **本方案独占** | **串行点**：跑构建期间，Mod 方案不要改 `data/duelx/` 或重跑 `build-data` |
| `public/js/render/*`, `public/js/render-guicheng/*` | **本方案独占** | **100% 独立**，可与 Mod 方案任意任务全程并行 |
| `tools/check-imports.mjs`, `tools/ci.mjs`, `docs/ARCHITECTURE.md` | **本方案独占** | 放在所有 Mod 接入完成后或分两段合入（先加只 warn 规则，最后开 `--strict`） |
| `server/modes/index.js` 注册行 | **共享汇合点** | 避免多个 Mod PR 同时改同一行：先由本方案留好 `registerModeAdapter()`，各 Mod 按顺序单行合入 |

## Global Constraints

- **Formatting:** Two spaces for JavaScript indentation; no Tab indentation.
- **Determinism:** `server/sim/` stays pure ESM (no Node APIs, no `Math.random`, no clocks, only `server/sim/detmath.js`).
- **Golden invariance:** Pure refactors must produce **0 drift** in `test/golden/*.json` (294 matches baseline).
- **Generated data:** Never hand-edit `data/*.json` or `data/duelx/*.json`.
- **Pure official versions:** `data/versions/*` must contain zero play-set mode rows, zero `zj` records, and zero `jibianBonds.json`.
- **i18n:** All interface strings go through `t('…')` across every pack under `public/i18n/`.
- **Import boundaries:** `node tools/check-imports.mjs --strict` passes with 0 violations.
- **One topic per commit/PR:** No attribution trailers.

## Review Focus

1. **Cross-mode lock bypass via raw WebSocket (`room.setInfinite`):** Modified client sending `room.setInfinite` or `room.create { mode: 'solo_infinite', difficulty: 'ZHAJING' | 'ANNIHILATION' | 'DUEL' }` must be rejected by `assertRoomLock` (pinned in Task A3).
2. **Official version ladders polluted by play-set modes:** `offered()`, `modesOf()`, `laddered()`, and `listPlaySetsForVersion()` must never expose `ZHAJING` / `ANNIHILATION` / `DUEL` inside official difficulty ladders (pinned in Task A1 & A2).
3. **Overlay drift when base `data/config.json` updates:** `tools/build-modes.mjs --check` must fail immediately when any derived overlay drifts from base `data/config.json` (pinned in Task A2).
4. **Concurrent room singleton pollution:** Two rooms using different `ModeAdapter`s or different official versions must never mutate shared `getData()` or `MetaRegistry` (pinned in Task A1 & A3).
5. **Dual-renderer theme state leakage:** Switching `ThemeSlot` between `covenant` and `regulation` must leave zero stale module-level renderer state (pinned in Task A5).

---

### Task A1: Freeze Single-Source Mode Contract (`shared/modes/` & `server/modes/{contract,index}.js`)

**并行度：** 立即执行（**阻塞** Mod 方案的注册步骤，需最先合入）。

**Files:**
- Create: `shared/modes/manifest.js`
- Create: `shared/modes/index.js`
- Create: `server/modes/contract.js`
- Create: `server/modes/index.js`
- Modify: `shared/constants.js` (delegate `DIFFICULTY_NAMES`, `DIFFICULTY_COLORS`, `difficultyTheme` to `shared/modes/`)
- Modify: `public/js/screens/extensionModes.js` (stop hand-copying `ZHAJING_DIFFICULTY` / `DUEL_DIFFICULTY`; read from `shared/modes/`)
- Modify: `server/versions.js` (`playSetsOf` delegates to `listPlaySetsForVersion`)
- Test: `test/shared/modes.test.js`, `test/modes/host.test.js`

**Interfaces:**
- Produces (frozen contract consumed by all 4 mods in `entertainment-mods-plan.md`):
  - `MODE_MANIFESTS`, `getMode(id)`, `modeOfRoom(room)`, `modeOfDifficulty(d)`, `modeSupportsVersion(modeId, versionId, data?)`, `listPlaySetsForVersion(versionId, config, data?)`
  - `ModeAdapter`: `{ id, manifest, dataOverlay?, roomRules?, matchHooks?, simHooks?, clientUI? }`
  - `registerModeAdapter(adapter)`, `getModeAdapter(roomOrId)`, `composeRoomData(room, baseData)`, `assertRoomLock(room, action)`, `buildMatchModeOpts(room, baseData)`

- [ ] **Step 1: Write failing tests in `test/shared/modes.test.js` and `test/modes/host.test.js`**
  - Verify manifests are frozen, unique, disjoint from official `DIFFICULTIES`.
  - Verify `modeOfRoom` maps `DUEL`/`ZHAJING`/`ANNIHILATION` rooms and returns `null` for all official rooms.
  - Verify `composeRoomData(officialRoom, baseData) === baseData` (strict ref equality).
  - Verify `assertRoomLock` rejects `setInfinite` when `locks.allowInfinite === false`.
- [ ] **Step 2: Run tests to verify failure**
  - Run: `node --test test/shared/modes.test.js test/modes/host.test.js`
  - Expected: FAIL (modules not found).
- [ ] **Step 3: Implement `shared/modes/*` and `server/modes/{contract,index}.js`; wire `shared/constants.js`, `extensionModes.js`, `server/versions.js`**
  - Keep existing exports as thin re-exports/delegates for backward compatibility.
- [ ] **Step 4: Run targeted tests + import boundary check**
  - Run: `node --test test/shared/modes.test.js test/modes/host.test.js test/ui/extension-modes.test.js test/match/extension-modes-regression.test.js`
  - Run: `node tools/check-imports.mjs --strict`
  - Expected: All pass; 0 import violations.
- [ ] **Step 5: Commit**
  - `git commit -m "feat(arch): freeze shared/modes manifest and server/modes adapter contract"`

---

### Task A2: Decouple Official Version Data Axis from Play Sets

**并行度：** 与 Task A5（渲染）、Mod 方案的 Task M1-2（拆 `player/duel.js`）可并行；**与 `data/duelx/` 重建和 `build-data` 操作互斥**。

**Files:**
- Modify: `tools/build-data.mjs` (prevent `OURS_PLAY_SETS` from writing `annihilation`/`zhajing` mode rows, `zj` records, or `jibianBonds.json` into `data/versions/*`)
- Create: `tools/build-modes.mjs` (unified builder + `--check` drift detector wrapping mode overlays against base `data/config.json`)
- Modify: `package.json` (add `"build:modes"` and `"check:modes"` scripts)
- Test: `devtools/check-mode-isolation.mjs`, `test/match/mode-isolation-matrix.test.js`, `test/data-versions.test.js`

**Interfaces:**
- Produces: Pure official `data/versions/{act1autochess,act1autochess-v1_1,act2autochess-v2_1,act3autochess-v3_1_1}/`; `node tools/build-modes.mjs --check`

- [ ] **Step 1: Record current 16 violations**
  - Run: `node devtools/check-mode-isolation.mjs`
  - Expected: FAIL (16 violations across `act1*`, `act2*`, `act3*`).
- [ ] **Step 2: Scope `OURS_PLAY_SETS` in `tools/build-data.mjs` out of all version directory builds**
  - Do **not** remove `zhajing` from default `data/` yet (deferred to Mod 4 after active Zhajing session freezes).
- [ ] **Step 3: Create `tools/build-modes.mjs` with `--check` mode validating overlay parity with base `data/config.json`**
- [ ] **Step 4: Regenerate version builds and verify isolation passes**
  - Run: `node devtools/check-mode-isolation.mjs`
  - Run: `node --test test/match/mode-isolation-matrix.test.js test/data-versions.test.js`
  - Run: `node tools/build-modes.mjs --check`
  - Expected: 0 violations; all tests pass; exit 0.
- [ ] **Step 5: Commit**
  - `git commit -m "fix(data): keep data/versions pure official and add build-modes drift check"`

---

### Task A3: Split `server/lobby.js` (3412 lines) & Wire `Match.js` to `ModeAdapter`

**并行度：** 依赖 Task A1；**与 Task A5（渲染）、Mod 方案的 Task M1-2（拆 `duel.js`）、Task M2-1（`overlimit`）可并行**。

**Files:**
- Create: `server/lobby/{rooms,seats,votes,playsets,messages,reconnect}.js`
- Modify: `server/lobby.js` (constructor + fixed-order prototype installer with duplicate-name throw; fix stale `DESIGN (obsolete) §4.1` / `§4.3` citations)
- Modify: `server/match/Match.js` (accept optional `opts.modeAdapter`; keep `opts.registry` fallback and official path byte-identical)
- Test: `test/lobby-duel-room.test.js`, `test/match/zhajing-room-lock.test.js`, `test/docs-paths.test.js`, `test/modes/host.test.js`

**Interfaces:**
- Consumes: `server/modes/index.js` (`assertRoomLock`, `composeRoomData`, `getModeAdapter`, `buildMatchModeOpts`)
- Produces: Identical `Lobby` / `Room` public API; all play-set lobby hooks isolated inside `server/lobby/playsets.js`; `server/lobby.js` < 300 lines.

- [ ] **Step 1: Move cohesive method groups into the 6 `server/lobby/*.js` files without changing behaviour**
- [ ] **Step 2: Enforce `assertRoomLock(room, 'setInfinite')` in `server/lobby/playsets.js` and fix stale `DESIGN §` refs**
- [ ] **Step 3: Wire optional `opts.modeAdapter` into `server/match/Match.js`**
- [ ] **Step 4: Run tests + import check**
  - Run: `node --test test/lobby-duel-room.test.js test/match/zhajing-room-lock.test.js test/modes/host.test.js test/docs-paths.test.js`
  - Run: `node tools/check-imports.mjs --strict`
  - Expected: All pass (`server/lobby.js` citations cleared; only `gameplay-M1a.md` left for Mod 1).
- [ ] **Step 5: Commit**
  - `git commit -m "refactor(lobby): split lobby.js and wire Match to ModeAdapter host"`

---

### Task A4: Split `server/match/gamedata.js` (1650 lines) with Hook Slots

**并行度：** 依赖 Task A1；**与 Task A5（渲染）可并行**。完成后解锁 Mod 3 / Mod 4 的钩子收口。

**Files:**
- Create: `server/match/gamedata/{roster,rounds,economy,scale,bans}.js`
- Modify: `server/match/gamedata.js` (thin composer delegating to the 5 submodules + optional `modeAdapter.matchHooks`)
- Test: `test/match/zhajing-mode.test.js`, `test/match/annihilation-erosion.test.js`, `test/match/annihilation-chapters.test.js`, `test/match/zhajing-economy.test.js`

- [ ] **Step 1: Run baseline tests before splitting**
- [ ] **Step 2: Extract `roster.js`, `rounds.js`, `economy.js`, `scale.js`, `bans.js` with duplicate-method guard**
- [ ] **Step 3: Re-run baseline tests + `node tools/check-imports.mjs --strict`**
- [ ] **Step 4: Commit**
  - `git commit -m "refactor(match): split gamedata.js into roster/rounds/economy/scale/bans"`

---

### Task A5: Unify `public/js/render/` (85 files) & `public/js/render-guicheng/` (88 files) via `ThemeSlot`

**并行度：** **全程独立**，可与本方案 A1–A4 及 Mod 方案任意任务**同时并行**。

**Files:**
- Create: `public/js/render/themes/{covenant,regulation,index}.js`
- Modify: `public/js/render/app.js`, `public/js/render/units.js` (accept frozen `RenderTheme` strategy hooks)
- Modify: callers of `public/js/render-guicheng/` (keep thin deprecated shims for one pass)
- Test: `test/render/*.test.js`, `test/ui/playtest6-bosshud.test.js`

- [ ] **Step 1: Generate exact diff list across the 80 shared filenames between `render/` and `render-guicheng/`**
- [ ] **Step 2: Add unit test asserting `resolveRenderTheme` returns frozen themes and switching back/forth leaks zero state**
- [ ] **Step 3: Extract regulation-only deltas into `themes/regulation.js` and route callers through `ThemeSlot`**
- [ ] **Step 4: Run `node --test test/render/*.test.js test/ui/playtest6-bosshud.test.js` + `npx eslint`**
- [ ] **Step 5: Commit**
  - `git commit -m "refactor(render): unify render and render-guicheng behind ThemeSlot"`

---

### Task A6: Enforce Architecture Boundaries in CI & Sync Docs

**并行度：** **收尾闸门** —— 在 Mod 方案全部接入完成后执行最终 `--strict` 合入。

**Files:**
- Modify: `tools/check-imports.mjs` (forbid core files outside `server/modes/`, `server/lobby/playsets.js`, `shared/modes/` from importing `server/modes/<id>/` directly)
- Modify: `tools/ci.mjs` (include `check-mode-isolation.mjs` and `build-modes.mjs --check`)
- Modify: `docs/ARCHITECTURE.md`, `docs/DATA.md`, `docs/EXTENSION_MODE.md`
- Test: `test/docs-consistency.test.js`, `test/docs-paths.test.js`, `test/sim/detmath.test.js`, `node tools/golden.mjs`

- [ ] **Step 1: Add negative-fixture test for the new mode-boundary rule in `tools/check-imports.mjs`**
- [ ] **Step 2: Wire `check-mode-isolation.mjs` and `build-modes.mjs --check` into `tools/ci.mjs`**
- [ ] **Step 3: Update `docs/ARCHITECTURE.md`, `docs/DATA.md`, `docs/EXTENSION_MODE.md`**
- [ ] **Step 4: Run full gate suite (`check-imports --strict`, `check-mode-isolation`, `build-modes --check`, `i18n check --all --strict`, `docs-*`, `detmath`, `golden` 294/294)**
- [ ] **Step 5: Commit**
  - `git commit -m "chore(arch): enforce core/version/mode boundaries in CI and update docs"`
