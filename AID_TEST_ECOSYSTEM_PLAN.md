# AID Test Ecosystem Consolidation & Migration Plan

> **Purpose:** Unify AI Dungeon script testing across `aid-testlib`, `aid-testbeds`, `<aid-app>/test/`, `aid-connector`, and `schemanix` (`driver-aid`), eliminating duplicated harnesses, hardcoded local paths, and hardcoded scenario IDs while preserving a single source of truth per app.

---

## Target Architecture Summary

```text
Layer 4: Concrete Suites & Examples
  ├── <aid-app>/test/unit/       # Single-app offline VM tests (uses aid-testlib/unit)
  ├── <aid-app>/test/live/       # Single-app live draft tests (uses aid-testlib/live)
  └── aid-testbeds/              # (Renamed from aid-testbeds-live)
      ├── unit/                  # Multi-script offline VM cascade suites
      ├── live/                  # Multi-script live cascade suites (configurable MUT + supporting slots)
      └── examples/              # Minimal creator templates (links to app repos, no duplicate suites)

Layer 3: Reusable Live Test Harness
  └── aid-testlib/live           # createDraftTestbed, createCascadeTestbed, sendTurn, driveContinues,
                                 # createTestRecorder, runSuite, assertions (peerDep: aid-connector)

Layer 2: Reusable Offline Sandbox Harness
  └── aid-testlib/unit           # createSlotVM, runHookCascade, QuickJS-faithful globals (zero network deps)

Layer 1: AI Dungeon Platform Drivers
  ├── aid-connector              # Single source of truth for AID GraphQL, auth, and action polling
  └── schemanix / driver-aid     # MCP / UI / schema automation delegating AID API calls to aid-connector
```

### Key Design Decisions
1. **Single `aid-testlib` Package:** One repo/npm package with subpath exports (`aid-testlib/unit` and `aid-testlib/live`), with `aid-connector` as an optional `peerDependency` so unit-only consumers don't pull network/auth dependencies.
2. **Rename `aid-testbeds-live` → `aid-testbeds`:** Scoped to **multi-script integration** (`live/` and `unit/`) plus lightweight `examples/`. Single-app suites live in `<aid-app>/test/` so there is only one source of truth per app.
3. **Configurable Cascade Slots (MUT + Supporting Scripts):** `createCascadeTestbed` accepts per-slot source specs (`{ type: "local", hooks }` or `{ type: "scenario", shortId }`), allowing a Module Under Test (MUT) to run against either local builds or pinned released scenario versions.
4. **Draft-Only Safety:** `aid-testlib/live` enforces `viewPublished: false` by default and never triggers `publishScenario`.
5. **`aid-connector` as Canonical Transport:** `schemanix`'s `driver-aid` delegates AID API/auth operations to `aid-connector` rather than duplicating GraphQL/token logic.

---

## Phase 1: Create `aid-testlib` Library (`aid-testlib/live` & `aid-testlib/unit`)

### Milestone 1.1: Repository & Package Scaffolding
- **Session 1.1.1 — Initialize `aid-testlib` Repo & Exports**
  - [x] Create `C:\git\aid-testlib` repository with `package.json` (`"exports": { "./unit": "./src/unit/index.js", "./live": "./src/live/index.js" }`).
  - [x] Configure `aid-connector` as an optional `peerDependency` (and `devDependency` for local tests).
  - [x] Add `README.md`, `LICENSE` (MIT), `.gitignore` (ignoring `.env`, `.testbed-state*.json`, `node_modules`).

### Milestone 1.2: `aid-testlib/live` Core Harness (Fixing Audit Findings)
- **Session 1.2.1 — Port & Harden `runner-utils.js` into `src/live/`**
  - [x] Port `sendTurn`, `driveContinues`, `getRepoBuildMeta`, and `createTestRecorder` from `aid-testbeds-live/shared/runner-utils.js`.
  - [x] **Fix silent timeout:** Throw an explicit timeout error in `sendTurn` when `checkActionRequest` polling exhausts `maxPolls`.
  - [x] **Fix state path & concurrency:** Default `.testbed-state.<key>.json` (or `statePath` option) relative to `process.cwd()`, avoiding writes into `node_modules` and concurrent key clobbering.
  - [x] **Optional hooks:** Allow `{ sharedLibrary, onInput, onModelContext, onOutput }` in `createDraftTestbed` to accept `{ file }` or `{ code }` (or path strings) and default omitted hooks to `""`.
  - [x] **Draft-mode enforcement & `--ephemeral`:** Default `viewPublished: false` in `playAdventure` and track created scenario IDs for `--ephemeral` cleanup in `cleanup()`.
- **Session 1.2.2 — Assertions, `runSuite`, & `createCascadeTestbed`**
  - [x] Implement `runSuite(name, config, fn)` wrapper handling setup, `try/catch/finally`, `writeResultsCard`, and `process.exitCode`.
  - [x] Implement assertion helpers: `sendAndExpect`, `findCard`, `assertNoLeak`.
  - [x] Implement `createCascadeTestbed(client, { key, title, prompt, slots, ... })` supporting per-slot `{ type: "local", hooks }` (deployed to state-tracked/ephemeral draft scenarios) and `{ type: "scenario", shortId }` (attached directly), wired in waterfall order.
  - [x] Add unit tests (mocked `AIDClient`) verifying timeout errors, optional hooks, per-key state files, and ephemeral cleanup.

### Milestone 1.3: `aid-testlib/unit` Offline VM Harness
- **Session 1.3.1 — Extract QuickJS-Faithful VM Simulator**
  - [x] Design `createSlotVM(shared, slotState)` modeling isolated per-slot `state`/`globalThis` and shared `storyCards`, `history`, `info`, `log`.
  - [x] Match AI Dungeon QuickJS quirks (`addStoryCard` 1-arg vs 5-arg signatures, `removeStoryCard`, `stop` global mutation, `history` item shape).
  - [x] Implement `runHookCascade(slots, hookName, text, stop)` for single-slot and multi-slot (`input` → `context` → `output`) execution.
  - [x] Add self-tests in `aid-testlib` verifying slot isolation and hook propagation.

### Milestone 1.4: Publish `aid-testlib`
- **Session 1.4.1 — Local Linking & npmjs Release**
  - [x] Verify `aid-testlib` locally via `file:../aid-testlib` (both unit and live on `aid-modules`).
  - [x] Publish `aid-testlib@0.1.0` to npmjs (alongside ensuring `aid-connector` is up to date on npmjs).

---

## Phase 2: Migrate Single-App Suites into `<aid-app>/test/`

> **Goal:** Establish one source of truth per app (`aid-modules`, `Entity-Cards`, `Inner-Entity`) for both `unit` and `live` tests.

### Milestone 2.1: `aid-modules`
- **Session 2.1.1 — Migrate `aid-modules/test/`**
  - [x] Add `aid-testlib` (`devDependency`, `"^0.1.0"`) to `aid-modules/package.json` with `"test"` (unit) and `"test:live"` scripts.
  - [x] Move live pre-publish regression from `aid-testbeds-live/testbeds/aid-modules/run.js` into `aid-modules/test/live/run.js` using `aid-testlib/live` (`runSuite`, `sendAndExpect`).
  - [x] Refactor `aid-modules/test/test_cscp.js` (where helpful) to use `aid-testlib/unit`.
  - [x] Run both `npm test` and `npm run test:live` in `aid-modules` and verify pass.

### Milestone 2.2: `Entity-Cards`
- **Session 2.2.1 — Migrate `Entity-Cards/test/`**
  - [x] Add `aid-testlib` (`devDependency`) to `Entity-Cards/package.json` with `"test"` and `"test:live"` scripts.
  - [x] Move live pre-publish regression from `aid-testbeds-live/testbeds/entity-cards/run.js` into `Entity-Cards/test/live/run.js` using `aid-testlib/live`.
  - [x] Replace duplicated `createSlotVM` in `Entity-Cards/test/test_cscp_entity_cards.js` with `aid-testlib/unit`.
  - [x] Run both `npm test` and `npm run test:live` in `Entity-Cards` and verify pass.

### Milestone 2.3: `Inner-Entity`
- **Session 2.3.1 — Migrate `Inner-Entity/unittest/` (or `test/`)**
  - [x] Add `aid-testlib` (`devDependency`) to `Inner-Entity/package.json` with `"test"` and `"test:live"` scripts.
  - [x] Move live pre-publish regression from `aid-testbeds-live/testbeds/inner-entity/run.js` into `Inner-Entity` using `aid-testlib/live`.
  - [x] Refactor duplicated VM setup in `Inner-Entity/unittest/` to use `aid-testlib/unit`.
  - [x] Run both `npm test` and `npm run test:live` in `Inner-Entity` and verify pass.

---

## Phase 3: Reorganize `aid-testbeds-live` → `aid-testbeds`

> **Goal:** Transform this repo into a clean consumer of `aid-testlib` focused on multi-script integration (`live/` & `unit/`) and minimal creator `examples/`.

### Milestone 3.1: Restructure Directory Layout & Dependencies
- **Session 3.1.1 — Reorganize Folders & Replace `shared/runner-utils.js`**
  - [x] Update `package.json` to depend on `aid-testlib` (and remove direct `"aid-connector": "file:../aid-connector"`, switching to `"^0.2.0"` for `deploy_snapshots.js`).
  - [x] Create `live/`, `unit/`, and `examples/` directories.
  - [x] Remove migrated single-app suites (`testbeds/aid-modules`, `testbeds/entity-cards`, `testbeds/inner-entity`) and `shared/runner-utils.js`.
  - [x] Update `README.md`, `package.json` (`"name": "aid-testbeds"`), and GitHub repo/remote (`viosca/aid-testbeds-live` → `viosca/aid-testbeds`; local folder rename deferred until IDE workspace closes).

### Milestone 3.2: Migrate Multi-Script Live Cascades (`live/`)
- **Session 3.2.1 — Configurable Waterfall Cascades**
  - [x] Migrate `triad-waterfall` and `cscp-grand-waterfall` to `live/` using `createCascadeTestbed` with configurable MUT vs. supporting-script slot overrides (`live/slot-config.js` supporting CLI/env `local` path vs. `scenario` `shortId`).
  - [x] Ensure `viewPublished: false` is enforced across `triad-waterfall` and `autocards`.
  - [x] Migrate `autocards` and `waterfall` to `live/` using `aid-testlib/live` (`runSuite`, `createCascadeTestbed`, `createTestRecorder`).
  - [x] Run all `live/` cascades (`triad-waterfall`, `waterfall`, `cscp-grand-waterfall`, `autocards`) and verify `"Test Results"` cards & assertions pass.

### Milestone 3.3: Multi-Script Offline Cascade Unit Tests (`unit/`) & Creator `examples/`
- **Session 3.3.1 — Add `unit/` Cascades & `examples/` Templates**
  - [x] Add multi-script VM cascade tests in `unit/cascade-waterfall.test.js` using `aid-testlib/unit` (CSCP multi-slot handoff, AM → EC → IE & AM → IE → EC waterfalls) runnable with zero network calls.
  - [x] Create `examples/minimal/` (annotated copy-paste template for external creators) and link `README.md` to `aid-modules/test`, `Entity-Cards/test`, and `Inner-Entity/unittest` as real-world references.

---

## Phase 4: Consolidate `schemanix` (`driver-aid`) with `aid-connector`

> **Goal:** Eliminate split-brain GraphQL/auth logic between `aid-connector` and `schemanix`'s `driver-aid`.

### Milestone 4.1: Audit & Align Transport Boundary
- **Session 4.1.1 — Map `driver-aid` Operations to `aid-connector`**
  - [x] Inventory all AID GraphQL queries, mutations, and auth flows in `schemanix`'s `driver-aid` vs. `aid-connector`.
  - [x] Identify any missing `aid-connector` methods or `.d.ts` type definitions needed by `schemanix` (TypeScript + Vitest).
- **Session 4.1.2 — Delegate `driver-aid` API Calls to `aid-connector`**
  - [x] Update `aid-connector` (`v0.2.1`) `queries.js` / `sdk.js` / `sdk.d.ts` with `saveSettings` and `imageLibrary` methods (ready to publish to npmjs).
  - [x] Refactor `driver-aid` (`AidDriver.ts` & `images.ts`) to delegate `saveSettings` and all `imageLibrary` calls to `aid-connector`.
  - [x] Run `schemanix` typecheck, build, and Vitest suite (`103/103` tests passed).
