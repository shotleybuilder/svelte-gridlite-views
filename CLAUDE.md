# CLAUDE.md

This file provides guidance to Claude Code when working with this repository.

## Project Overview

**svelte-gridlite-views** is a Svelte 5 library for saving and restoring table view configurations (filters, sorting, columns), kept by a `ViewStorage`: PGLite, localStorage or the app's own. It is the companion library to `@shotleybuilder/svelte-gridlite-kit`.

This is a **SvelteKit package library**, not a standalone app. The package is published to npm and consumed by other Svelte applications.

Forked from `svelte-table-views-tanstack` (v0.1.7), replacing TanStack DB with PGLite as the persistence layer.

## Development Commands

Uses **pnpm**, pinned via `packageManager` in `package.json` (`pnpm@12.28.0`, as in svelte-gridlite-kit). Install pnpm with `brew install pnpm`; any other pnpm hands off to the pinned version. pnpm settings live in `pnpm-workspace.yaml` (`allowBuilds`).

```bash
pnpm install               # Install dependencies
pnpm dev                   # Demo app (src/routes/demo)
pnpm check                 # svelte-check
pnpm test:run              # All tests once (unit + component); `pnpm test` watches
pnpm lint                  # Prettier --check, then ESLint
pnpm format                # Prettier --write
pnpm package               # svelte-package + publint -> dist/
pnpm build                 # Demo build + package
```

CI (`.github/workflows/ci.yml`) runs install `--frozen-lockfile`, check, test:run, lint, package and build on every push to `main` and every pull request.

## Testing

- Vitest, two projects in `vite.config.ts` (as in svelte-gridlite-kit):
  - **unit** (Node): `src/lib/**/*.test.ts` and `src/tests/*.test.ts`, against an in-memory PGLite or a fake `localStorage` (`src/tests/helpers.ts`: `memoryDb`, `config`, `eventually` for live-query updates, `fakeLocalStorage`). PGLite takes seconds to start, so its timeouts are 30 s. `initViewStore` needs `window`: create the db first, then `vi.stubGlobal("window", {})` (with a window present PGLite takes its browser path).
  - **The storage contract:** `src/tests/storage-contract.ts` holds the cases every `ViewStorage` must pass; each storage's test file runs it (PGLite, localStorage, and the reference `src/tests/memory-storage.ts`). A new storage rule goes there first.
  - **component** (jsdom): `src/**/*.svelte.test.ts`, mounting the components over a fake `ViewStoreBundle` (`src/tests/fake-store.ts`).
- `it.fails` pins a known bug (Findings in `.claude/sessions/2026-12-18-devkit-tooling-baseline.md`): it passes while the bug exists and turns red once it's fixed; then make it `it`.
- Lint and svelte-check run at 0 warnings (the 0.2.1 baseline's debt was cleared in #12); keep it so.

## Git hooks

Install once per clone: `.githooks/setup.sh` (sets `core.hooksPath`). `pre-commit` runs the fleet's light checks (`.githooks/sertantai-light.sh`: no `.env` files, secrets or tenant names), validates staged session docs, then `pnpm check` and `pnpm test:run` unless every staged file is a doc. `pre-push` adds lint and package. Never use `--no-verify`. `.githooks/sertantai-light.sh` and `scripts/maintenance/session_index.py` are verbatim copies of the sertantai-hub devkit masters: re-copy them, never edit them.

## Sessions and roadmap

The sertantai fleet's process (sertantai-hub `devkit/`, plugin `sertantai`, installed at project scope in `.claude/settings.json`): `/sertantai:session-start` (plan mode first) and `/sertantai:session-close`. This repo's values: `.claude/session-profile.md`. Session format: `.claude/sessions/README.md`; validate with `scripts/maintenance/session_index.py --check`. The roadmap is the tracker: `.claude/versions/vX.Y.md`, exactly one `status: active`.

## Architecture

### Core Data Flow

```
UI Components (Svelte)
    ↕ (events/props)
Svelte Stores (a cache per grid: refreshed after each write and on the storage's watch)
    ↕ (ViewStorage)
pgliteViewStorage ── SQL + live queries ── PGLite tables (_gridlite_views, _gridlite_view_groups, kit's _gridlite_column_state) ── IndexedDB
localStorageViewStorage ── one JSON document per grid (<prefix>:v1:<gridId>)
the app's own ViewStorage (e.g. its server)
```

### Key Files

- **`src/lib/stores/view-store.ts`** - Core: `initViewStore(storage, gridId)` factory returning grid-scoped store bundle with reactive stores + CRUD actions + group actions
- **`src/lib/storage/types.ts`** - `ViewStorage`, the interface every storage implements, and the rules it must keep
- **`src/lib/storage/rules.ts`** - The rules over an in-memory grid document, and `docStorage()`, which localStorage (and the test reference) build on
- **`src/lib/storage/index.ts`** - The `./storage` subpath entry (since 0.4.1): the storages and their types, no components, so plain Node can import them. Never import a component into it: `pnpm package` runs `scripts/development/check-node-entry.mjs`, which loads it in plain Node by package self-reference and round-trips both storages
- **`src/lib/storage/pglite.ts`**, **`local.ts`**, **`move.ts`** - `pgliteViewStorage`, `localStorageViewStorage`, `moveViews`
- **`src/lib/db/views.ts`** - SQL for the _gridlite_views table (internal since 0.3.0; `pgliteViewStorage` calls it)
- **`src/lib/db/groups.ts`** - SQL for the _gridlite_view_groups table (internal since 0.3.0)
- **`src/lib/db/columns.ts`** - SQL for svelte-gridlite-kit's _gridlite_column_state table, as the kit's adapter reads and writes it (internal; since 0.4.0)
- **`src/lib/db/migrations.ts`** - Schema DDL + idempotent migration runner
- **`src/lib/components/ViewSelector.svelte`** - Dropdown for selecting/renaming/deleting views
- **`src/lib/components/ViewSidebar.svelte`** - Persistent sidebar panel for browsing/managing views (alternative to ViewSelector)
- **`src/lib/components/SaveViewModal.svelte`** - Modal for saving new views
- **`src/lib/types.ts`** - All TypeScript interfaces; the filter, sort, group and aggregate types are svelte-gridlite-kit's (type-only imports from `@shotleybuilder/svelte-gridlite-kit/types`), re-exported
- **`src/lib/index.ts`** - Public API exports

### Key Design Differences from svelte-table-views-tanstack

1. **Prop-based stores** (not global): Each grid gets its own `ViewStoreBundle` via `initViewStore(storage, gridId)`. Components receive the bundle as a `viewStore` prop.
2. **A storage interface** (since 0.3.0): PGLite (SQL tables with JSONB columns, live queries), localStorage, or the app's own.
3. **Grid-scoped views**: Views belong to a `grid_id`, enabling multiple grids per app.
4. **Consumer provides the storage** (and, for PGLite, the instance): the library does NOT create its own database.

### Store Architecture

`initViewStore(storage, gridId)` returns a `ViewStoreBundle`:
- **`gridId`** - The grid id passed to `initViewStore`
- **`savedViews`** - Readable store of all views for this grid (sorted by name; refreshed after writes and on the storage's watch)
- **`recentViews`** - Readable store of recent views (last 7 days, top 5)
- **`savedGroups`** - Readable store of all groups for this grid (sorted by sortOrder; refreshed like savedViews)
- **`activeViewId`** - Writable store tracking selected view
- **`activeViewModified`** - Writable store tracking unsaved changes
- **`activeView`** - Derived store (activeViewId + savedViews)
- **`ready`** - Readable boolean, true after migrations complete; stays false if init fails
- **`error`** - Readable `Error | null`, the initialization error if init failed
- **`actions`** - View CRUD methods: save, load, update, delete, rename, markModified, clearActive, nameExists, getStorageStats, setDefaultView, loadDefaultView, waitForReady
- **`groupActions`** - Group CRUD methods: createGroup, renameGroup, updateGroupIcon, deleteGroup, reorderGroups, moveViewToGroup, groupNameExists
- **`destroy()`** - Cleanup live query subscriptions

### Component Pattern

Components accept `viewStore: ViewStoreBundle` as a prop:
```svelte
<ViewSelector {viewStore} on:viewSelected={handler} />
<ViewSidebar {viewStore} on:viewSelected={handler} />
<SaveViewModal {viewStore} bind:open={showModal} config={currentConfig} on:save={handler} />
```

Styling: scoped CSS only (no Tailwind in the components), and every colour is `var(--gl-<token>, <light colour>)` with svelte-gridlite-kit's token names. ViewSidebar's 0.2 colour variables were removed in 0.4.0. `src/tests/theme.test.ts` scans for this.

ViewSelector (dropdown) and ViewSidebar (persistent panel) are interchangeable — same `viewStore` prop, same `viewSelected` event. The sidebar also supports persisted group management (create/rename/delete groups, drag-and-drop views between groups).

### SQL Tables

- **`_gridlite_views`** - View definitions with JSONB config columns, optional `group_id` FK
- **`_gridlite_view_groups`** - Group definitions (name, icon, sort_order) scoped by grid_id
- **`_gridlite_column_state`** - svelte-gridlite-kit's table, created if missing with the kit's exact shape: one row per (grid_id, view_id, column_name); the grid's own state is `view_id = '__default__'`. Keep its shape in step with the kit's migrations (`~/Desktop/svelte-gridlite-kit/packages/pglite/src/migrations.ts`)
- `_gridlite_views.aggregate_filters` (JSONB) is the kit's column too; views store `config.aggregateFilters` there since 0.4.0

### Validation Rules

- 50 view limit per grid, 20 group limit per grid: enforced atomically by the storage (PGLite: one conditional statement; localStorage: one synchronous read-check-write)
- 100 char max for view and group names, 500 for descriptions: enforced by the store, which also trims names
- Unique view names per grid: the storage, atomically (no DB constraint in PGLite, since rows stored before 0.3 may share names)
- Unique group names per grid: the storage (PGLite: the DB constraint, mapped to a clear error by `pgliteViewStorage`)
- The rules every storage keeps are in `src/lib/storage/types.ts` and pinned by `src/tests/storage-contract.ts`
- Limits and messages are in `src/lib/db/limits.ts` and the Store API skill

## Peer Dependencies

- `svelte: ^5.0.0`
- `@shotleybuilder/svelte-gridlite-kit: ^0.14.0 || ^1.0.0-rc.1`, required: types only (`/types`, `/adapter`); nothing in `src/lib` imports the kit at runtime: keep it so. Dev dependency pinned to 1.0.0-rc.1.
- `@electric-sql/pglite: >=0.5.0 <0.7.0`, optional (`peerDependenciesMeta`): needed only for `pgliteViewStorage`. The same range as svelte-gridlite-kit's pglite adapter; tests run on 0.5. Nothing in `src/lib` imports PGLite at runtime (type imports only): keep it so.

## SSR Safety

`initViewStore()` throws if called on the server, and PGLite is browser-only (WASM). Consuming pages should use `export const ssr = false` or `{#if browser}` guards.

## Claude Code Skills

| Skill | Path | What it covers |
|-------|------|----------------|
| Quick Start | `.claude/skills/quick-start/SKILL.md` | Install, SvelteKit config, PGLite init, minimal integration, common mistakes |
| Store API | `.claude/skills/store-api/SKILL.md` | `initViewStore()` signature, all 8 stores with types, all 12 view actions + 7 group actions with signatures |
| Components | `.claude/skills/components/SKILL.md` | ViewSelector, ViewSidebar (groups, drag-and-drop) & SaveViewModal props/events, Update vs Save New pattern, ViewConfig type |
| View CRUD | `.claude/skills/view-crud/SKILL.md` | Full lifecycle (save → load → modify → update → delete), default views, storage stats |
| Recipes | `.claude/skills/recipes/SKILL.md` | sgk integration, multiple grids, default view auto-load, migration from svelte-table-views-tanstack |

## Reference Demos

| Route | What it demonstrates |
|-------|---------------------|
| `src/routes/demo/+page.svelte` | Full integration: PGLite or localStorage (`?storage=local`), view store, ViewSelector, ViewSidebar with persisted groups, SaveViewModal, filter presets, column visibility, storage stats, default views, drag-and-drop, cleanup |

## Common Integration Patterns

### 1. Initialize a Storage + View Store
```ts
import { PGlite } from '@electric-sql/pglite';
import { live } from '@electric-sql/pglite/live';
import { initViewStore, pgliteViewStorage, localStorageViewStorage } from '@shotleybuilder/svelte-gridlite-views';

const db = await PGlite.create({ extensions: { live } });
const viewStore = initViewStore(pgliteViewStorage(db), 'my-grid');
// or, without PGLite: initViewStore(localStorageViewStorage(), 'my-grid')
await viewStore.actions.waitForReady();
```

### 2. Save Current Config as a View
```ts
const config = { filters: [...], filterLogic: 'and', sorting: [...], grouping: [], columnVisibility: {...}, columnOrder: [], columnWidths: {} };
await viewStore.actions.save({ name: 'My View', config, description: 'Optional description' });
```

### 3. Load a View and Apply Config
```svelte
<ViewSelector {viewStore} on:viewSelected={(e) => applyConfig(e.detail.view.config)} />
```

### 4. Update vs Save New (Split Button)
```ts
if ($activeViewId && $activeViewModified) {
  await viewStore.actions.update($activeViewId, { config: newConfig });
} else {
  showSaveModal = true;
}
```

### 5. Cleanup on Destroy
```ts
import { onDestroy } from 'svelte';
onDestroy(() => viewStore.destroy());
```

## Demo Application

`src/routes/` contains a demo SvelteKit app for testing during development. NOT part of the published package. The demo creates an in-memory PGLite instance (or, with `?storage=local`, uses localStorage) and initializes the view store on mount.
