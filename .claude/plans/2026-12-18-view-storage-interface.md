# Plan: View storage interface (#6), r2 after plan review

## Context

`initViewStore(db: PGliteWithLive, gridId)` ties saved views and groups to PGLite. The consuming app is moving its big grids to the kit's HTTP adapter (kit#70), whose tables are too large for the browser, so without PGLite there is nowhere to keep views. kit#70's 0.1.0 waits for this issue: its eight persistence methods (`~/svelte-gridlite-kit/packages/core/src/lib/adapter.ts:181-211`) will delegate to a `ViewStorage`.

#6 puts the store over a storage interface, with PGLite and localStorage storages and a one-time move helper. #11 pinned the behaviour first (store and db tests). #12 made the components show the store's errors.

**Decisions:**
- **S1 Decision 1 (2026-12-18):** 0.3.0 removes these raw db exports: `saveView`, `loadView`, `loadViews`, `deleteView`, `loadDefaultView`, `setDefaultView`, the five group functions, `ViewRow` and `ViewGroupRow`.
- **Jason (2026-12-18):**
  - Column-state methods are **optional** on `ViewStorage`. `pgliteViewStorage` leaves them out, because PGLite grids keep column state in the kit's own `_gridlite_column_state`. sgv never touches that table.
  - The plan reviewer runs before approval: r1 is triaged below.

**Consumer checked (read-only, `~/Desktop/sertantai-compliance/frontend/src/routes/`):**
- **Calls:** `runViewMigrations(db)` then `initViewStore(db, '<grid>')`, in `browse/+page.svelte:908-909` and `app/glossary/+page.svelte:224-225`.
- **Imports:** the types `ViewConfig` and `SavedView`, in `lib/views/*.ts`.
- **No raw db function** is used.

So 0.3.0 works for it unchanged, through the PGLite overload and the kept `runViewMigrations`.

## Plan review (r1, `sertantai:plan-reviewer`, 2026-12-18, 64k tokens): triage

| # | Finding | Triage | Where answered |
|---|---|---|---|
| B1 | `moveViews` conflicts undecided; legacy duplicate names | Take | Design 5: each case decided; S10 extended |
| B2 | "No SQL change" contradicts insert-as-given | Take | Design 2 lists the SQL changes; pass rule and stop reworded |
| B3 | Demo toggle and components doc left open | Take | The demo toggle is in; the components skill is out (nothing changes for it) |
| B4 | Types and signatures undefined | Take | Design 1 written in full; `ViewSnapshot` dropped; `MoveResult` and the local document shape defined; the PGLite storage alone maps the unique violation |
| M5 | Unknown ids, quota, unavailable storage, races | Take | Design 1 "Unknown ids", Design 3 "Failures"; S2, S4 and S6 extended; S12 added |
| M6 | Todo 2 breaks `check`; todos name no files | Take | `saveView`/`createGroup` stay as internal wrappers over the new inserts; each todo names its files; the reference storage is `src/tests/memory-storage.ts` |
| M7 | `contract.ts` would ship | Take | Moves to `src/tests/storage-contract.ts` (`src/tests` isn't in `files`) |
| M8 | Refresh ordering and `watch` shape | Take | Design 4 "Refresh": latest-started wins, a destroyed guard; `watch` is two live queries |
| M9 | kit#70 fit (upsert, `aggregateFilters`) and the PGLite peer | Take | Design 6: no upsert (the kit composes load + update/insert); `aggregateFilters` stays with kit#70; the PGLite peer becomes optional (no runtime import of it exists) |
| Nit | Consumer paths | Take | Full root given above |

## Session

- **Type and title:** `feature`, "View storage interface"
- **Aim:** Put the view store over a `ViewStorage` interface, with PGLite and localStorage storages and a tested move helper, so views work without PGLite.
- **Version:** `"0.3"`, the Must row "#6 View store over a storage interface, **0.3.0**".

## Scope

**In:**
- **New in `src/lib/storage/`:**
  - `types.ts`;
  - `rules.ts`, the in-memory limit, uniqueness and not-found checks shared by local and the test reference;
  - `pglite.ts`;
  - `local.ts`;
  - `move.ts`;
  - the tests `pglite.test.ts`, `local.test.ts` and `move.test.ts`.
- **Test helpers:** `src/tests/storage-contract.ts` (the shared contract cases) and `src/tests/memory-storage.ts` (the reference storage).
- **The db modules:**
  - `db/views.ts` gains `insertView(db, gridId, view)`, and `saveView` becomes an internal wrapper that builds the record;
  - `db/groups.ts` gains `insertGroup(db, gridId, group)`, and `createGroup` becomes a wrapper;
  - `renameGroup` and `updateGroupIcon` check `affectedRows`.
  - The db tests keep calling the wrappers.
- **Store:** `stores/view-store.ts` is rewritten over `ViewStorage`.
- **Public exports** (`index.ts`, `types.ts`):
  - **Added:** `ViewStorage`, `ColumnStateEntry`, `MoveResult`, `pgliteViewStorage`, `localStorageViewStorage` and `moveViews`.
  - **Removed:** the raw functions, `ViewRow` and `ViewGroupRow`. They move to `db/rows.ts` as internal types.
  - **Kept:** `runViewMigrations`, and `initViewStore`, now overloaded.
- **`package.json`:** `peerDependenciesMeta: { "@electric-sql/pglite": { optional: true } }`.
- **Demo** (`src/routes/demo/+page.svelte`): a PGLite / localStorage toggle, held in the URL (`?storage=local`).
- **Docs:** README, CLAUDE.md, CHANGELOG, the skills `quick-start`, `store-api`, `view-crud` and `recipes`, plus a superseded note at the top of `docs/architecture-plan.md`.

**Out:**
- Table shapes, which don't change. `_gridlite_column_state` is never read.
- The components and the components skill.
- kit#70's wiring and its `ViewPreset` mapping.
- An exported conformance suite.
- #5.
- Publishing.

**Consumers:**
- **npm 0.3.0:** breaking only for imports of the raw db functions or `ViewRow`/`ViewGroupRow`. The PGLite overload keeps today's calls working for 0.3.x.
- **Shared tables:** no shape change. The INSERTs write more of the existing columns.
- **The consuming app:** unaffected now. It moves with `moveViews` in its own session.
- **kit#70:** implements its methods over `ViewStorage` (Design 6).

## Design

### 1. `ViewStorage` (`storage/types.ts`)

```ts
export interface ColumnStateEntry {            // field for field the kit's (adapter.ts:60-66); no kit import
  name: string; visible: boolean; width: number | null; position: number | null; label: string | null;
}
type ViewUpdates = Partial<Pick<SavedView, "name" | "description" | "config" | "originalQuery">>;

export interface ViewStorage {
  init?(): Promise<void>;
  watch?(gridId: string, onChange: () => void): Promise<() => void>;

  loadViews(gridId: string): Promise<SavedView[]>;                    // sorted by name
  loadView(gridId: string, id: string): Promise<SavedView | null>;
  insertView(gridId: string, view: SavedView): Promise<SavedView>;
  updateView(gridId: string, id: string, updates: ViewUpdates): Promise<void>;
  touchView(gridId: string, id: string): Promise<void>;
  deleteView(gridId: string, id: string): Promise<void>;
  setDefaultView(gridId: string, id: string): Promise<void>;
  loadDefaultView(gridId: string): Promise<SavedView | null>;

  loadGroups(gridId: string): Promise<ViewGroup[]>;                   // sorted by sortOrder
  insertGroup(gridId: string, group: Omit<ViewGroup, "sortOrder" | "isCollapsed">): Promise<ViewGroup>;
  renameGroup(gridId: string, id: string, name: string): Promise<void>;
  updateGroupIcon(gridId: string, id: string, icon: string | null): Promise<void>;
  deleteGroup(gridId: string, id: string): Promise<void>;
  reorderGroups(gridId: string, orderedIds: string[]): Promise<void>;
  moveViewToGroup(gridId: string, viewId: string, groupId: string | null): Promise<void>;

  loadColumnState?(gridId: string, viewId?: string): Promise<ColumnStateEntry[]>;
  saveColumnState?(gridId: string, columns: ColumnStateEntry[], viewId?: string): Promise<void>;
}
```

**The caller makes ids and timestamps.**
- The store builds the full record: `crypto.randomUUID()`, ISO times, `usageCount: 0`, `isDefault: false`.
- **`insertView`** stores `id`, `groupId`, `usageCount` and the three timestamps as given. It always stores `isDefault: false`; a default is set only by `setDefaultView`.
- **`insertGroup`** stores `id` and the timestamps as given, and assigns the next `sortOrder`.

**Rules each storage enforces atomically, with today's messages:**
- **`insertView`:**
  - `View limit reached (50 views per grid)`;
  - `A view named "x" already exists`;
  - `Group not found in this grid`, when `groupId` isn't in the grid.
- **`updateView`:** a duplicate name, though resending the view's own name passes (as `views.ts:198-199`).
- **`insertGroup` and `renameGroup`:**
  - `Group limit reached (20 groups per grid)`;
  - `A group named "x" already exists`. The PGLite storage maps the `23505` violation to this message; the store no longer does.

The store keeps the length checks and the trimming.

**Unknown ids:**
- **These throw:**
  - `updateView`, `setDefaultView`: `View not found in this grid`;
  - `moveViewToGroup`: `View or group not found in this grid`;
  - `renameGroup`, `updateGroupIcon`: `Group not found in this grid`. This is new for PGLite: a JS `affectedRows` check, with no SQL text change.
- **These are silent no-ops:** `touchView`, `deleteView` and `deleteGroup`.
- **`reorderGroups`** ignores ids not in the grid.
- **`deleteView`** also removes the view's column state, where implemented; deleting the default leaves no default.
- **`deleteGroup`** ungroups its views.
- **`touchView`** sets `usageCount + 1`, and sets `lastUsed` and `updatedAt` to now, as PGLite does today.

### 2. `pgliteViewStorage(db)` (`storage/pglite.ts`)

**Methods:**
- `init` runs `runViewMigrations(db)`.
- The other methods call the `db/*.ts` functions; `null` replaces `undefined`.

**SQL changes (the whole list; parameters only, never interpolated):**
- **`insertView` (`db/views.ts`)**, today's guarded INSERT (`views.ts:75-81`), now also:
  - writes `group_id`, `usage_count`, and `last_used`, `created_at` and `updated_at` from separate parameters;
  - guards `$group IS NULL OR EXISTS (group in grid)`.

  The thrown error tells a missing group apart from the limit and a duplicate.
- **`insertGroup` (`db/groups.ts`):** today's INSERT, with the id and both timestamps as parameters.
- **`saveView` and `createGroup`** become wrappers that build the record and call these.

**`watch`:**
- It opens two live queries on the grid: views ordered by name, and groups ordered by `sort_order`.
- Each calls `onChange` on every result after the first.
- It returns a function that unsubscribes both.
- Writes made elsewhere on the shared table (such as by the kit) still show.

### 3. `localStorageViewStorage(prefix = "gridlite-views")` (`storage/local.ts`)

**The document:**
- **The key** is `<prefix>:v1:<encodeURIComponent(gridId)>`.
- **The value** is one JSON document per grid:

  ```ts
  { schema: 1, views: SavedView[], groups: ViewGroup[], columnState: Record<string, ColumnStateEntry[]> }
  ```

  In `columnState`, the key `""` holds the grid's own state (no `viewId`); any other key is a view id.
- **Each write** reads the document, checks with `rules.ts`, mutates it and calls `setItem` once, all synchronously, so it can't interleave within a tab.
- **`loadViews`** sorts with `localeCompare`.

**Failures:**
- **A document that doesn't parse, or has an unknown `schema`:**
  - reads as empty, with one `console.warn`;
  - a write to it throws `Saved views for this grid are unreadable (key <key>)`, so it is never overwritten silently.
- **`setItem` failing** (the quota) throws `Saved views could not be stored: <message>`.
- **Unavailable `localStorage`:** `init` throws `localStorage is not available`, so the store's `error` is set (#11's failed-init path).

**Other tabs:**
- `watch` listens for the window `storage` event on its own key.
- Two tabs writing the same grid at once: the last write wins for that grid's document. This is documented as a limit in the recipes skill.

**Column state:** implemented.

### 4. The store (`stores/view-store.ts`)

**Overloads:**
- `initViewStore(storage: ViewStorage, gridId)`.
- `initViewStore(db: PGliteWithLive, gridId)` (deprecated):
  - detected by `typeof arg.live?.query === "function"`;
  - wrapped with `pgliteViewStorage`;
  - `console.warn` once per page;
  - removed in 0.4.0.

**Init:** `await storage.init?.()`, then `refresh()`, then `unwatch = await storage.watch?.(gridId, refresh)`. `ready`, `error`, `waitForReady` and `destroy` keep #11's contract, with `destroyed` checked after each await.

**Refresh:**
- `refresh()` takes a ticket (`++seq`) and loads the views and groups.
- It sets the stores only if its ticket is still the latest started and the store isn't destroyed, so a stale or late result never lands.
- **Write actions** await the storage call, then `await refresh()`, so a store over a storage without `watch` updates too.

**From the cache:**
- `recentViews`: `lastUsed` within the last 7 days, newest first, at most 5 (today's SQL);
- `nameExists` and `groupNameExists`: an exact name match, with an optional `excludeId`, as today;
- `getStorageStats`: counted from `savedViews`.

**`load(id)`:** `touchView`, then `loadView`; returns `undefined` for `null`.

### 5. `moveViews(from, to, gridIds): Promise<MoveResult>` (`storage/move.ts`)

```ts
interface MoveResult { grids: Record<string, {
  groups: { copied: number; merged: number; skipped: number };
  views:  { copied: number; renamed: number; skipped: number };
  errors: string[];                 // e.g. the limit reached; the rest of that grid stops
}> }
```

**Per grid, in this order:**
1. **Groups:**
   - a group whose id is already in `to` is skipped;
   - a group whose name `to` already has, under another id, is merged: its views go to the existing group;
   - every other group is inserted, in `sortOrder` order.
2. **Views, in name order:**
   - an id already in `to` is skipped;
   - a name `to` already has is renamed `Name (2)`, `(3)`…, cut to fit 100 characters. This covers rows from before 0.3 that share a name.
   - Otherwise the view is inserted with its mapped `groupId`, usage and timestamps.
3. **The default:** if `from` has one and `to` has none, it is set on the copied view; if `to` already has one, `to`'s stays.

**Refusals:**
- A refusal (the view or group limit) appends the message to `errors`, and stops that grid. The other grids go on.
- `moveViews` itself rejects only if `from` can't be read.

**Re-running:** a run is not atomic, but a re-run is safe, because ids already present are skipped. `from` is never changed.

### 6. kit#70 and the peer

- **No upsert in `ViewStorage`:** the kit's `saveView(gridId, preset)` can do `loadView`, then `updateView` or `insertView`.
- **`aggregateFilters`:** `ViewConfig` has no field for the kit's `ViewPreset.aggregateFilters` (`types.ts:327`), and sgv's PGLite doesn't store it today. kit#70 decides whether to drop it or to ask sgv for a field (a later issue). This is noted in the comment on kit#70.
- **The PGLite peer becomes optional:** nothing in `src/lib` imports PGLite at runtime (type imports only; checked).

### 7. Docs

- **README and quick-start:** the storage-first setup (`initViewStore(localStorageViewStorage(), id)` and `initViewStore(pgliteViewStorage(db), id)`).
- **store-api:** `ViewStorage` in full, the rules a storage enforces, the two factories, and the deprecated overload.
- **recipes:**
  - "Leaving PGLite", with `moveViews` and its result;
  - "Your own storage", which names the rules;
  - the cross-tab limit.
- **view-crud:** the setup line.
- **CLAUDE.md:** the data flow, the key files, the store architecture.
- **CHANGELOG `[Unreleased]`:**
  - Added: the storage interface, the two storages and `moveViews`.
  - Changed:
    - `initViewStore`'s first argument;
    - the optional PGLite peer;
    - a group rename or icon change on an unknown id now throws.
  - Deprecated: the PGLite overload.
  - Removed: the raw db exports, `ViewRow` and `ViewGroupRow`.

## Tests

Contract cases S1–S5 and S12 live in `src/tests/storage-contract.ts`. They run on memory (todo 1), PGLite (todo 2) and local (todo 3).

| # | Where | Case |
|---|---|---|
| S1 | contract | `insertView` then `loadView`/`loadViews` (name-sorted) round-trip every field: `groupId`, `usageCount`, the three timestamps, `undefined` description and query; `isDefault` stored false |
| S2 | contract | Refusals: the 51st view and a duplicate name, an unknown `groupId`, an `updateView` to a taken name (its own name passes), `updateView`/`setDefaultView` on an unknown id |
| S3 | contract | `setDefaultView` keeps one default; `deleteView` of the default leaves none and removes its column state (where implemented); `deleteView`/`touchView` on unknown ids are no-ops |
| S4 | contract | Groups: the next `sortOrder`, the 21st and a duplicate name refused, `renameGroup`/`updateGroupIcon` on unknown ids throw, reorder (unknown ids ignored), delete ungroups, `moveViewToGroup` refusals |
| S5 | contract | `touchView` bumps usage, `lastUsed` and `updatedAt`; no method touches another grid |
| S12 | contract | Ten concurrent `insertView`s with the limit at 45 leave 50, and five are refused |
| S6 | local | A corrupt document and an unknown `schema` read as empty and refuse writes; a quota `setItem` error gives the message; no `localStorage` makes init throw; `:` in grid ids can't collide; `watch` fires only for its key; column state round-trips with and without `viewId` |
| S7 | pglite | `watch` fires on a raw-SQL write; a row inserted as 0.2.x did reads unchanged; the `23505` mapping |
| S8 | store | `view-store.test.ts` passes over `pgliteViewStorage`; its non-PGLite cases rerun over local |
| S9 | store | The deprecated overload works and warns once; `recentViews` follows the 7-day / top-5 rule; a slow refresh started first never overwrites a later one; nothing is set after `destroy` |
| S10 | move | PGLite → local keeps ids, groups, the default, usage and timestamps. Legacy duplicate names are renamed `(2)`. A group-name clash merges. With `to` holding 49 views, one is copied and the limit is in `errors`. When both sides have a default, `to`'s stays. A re-run copies nothing. `from` is unchanged |
| S11 | component | `ViewSidebar` over a real local store: create a group, move a view into it, remount, still grouped |

## Pass rule

1. S1–S12 pass. Every earlier test passes, or has moved under a storage with the same assertions.
2. `pnpm check`, `pnpm test:run`, `pnpm lint`, `pnpm package` (publint) and `pnpm build` pass, with 0 warnings.
3. These searches come back empty or as stated:
   - `index.ts` exports none of the removed names;
   - `grep -rn "PGliteWithLive" src/lib/stores` finds only the overload;
   - `grep -rn "\${" src/lib/db/*.ts` finds no new interpolation (the existing `paramIndex` and `utcColumns` ones only);
   - `package.json` `files` doesn't include `src/tests`.
4. The SQL changes are only those Design 2 lists. The CHANGELOG has the entries, and the index check is clean.

**The stop (go back to Jason):**
- a SQL change beyond Design 2's list, or any table shape change;
- the kit's shapes can't be met without a kit dependency;
- the consuming app's calls would break;
- 6 hours pass with todo 5 not done;
- before a push or a comment.

## Todos (feature phases)

1. ⬜ **Build:** the contract and a reference storage. Files: `storage/types.ts`, `storage/rules.ts`, `src/tests/memory-storage.ts`, `src/tests/storage-contract.ts`, and a `memory-storage.test.ts` running the contract (S1–S5, S12).
2. ⬜ **Build:** the PGLite storage. Files: `db/views.ts` (`insertView`, with `saveView` as a wrapper), `db/groups.ts` (`insertGroup`, `createGroup` as a wrapper, the not-found checks), `db/rows.ts` (`ViewRow` and `ViewGroupRow` move here, re-exported from `types.ts` until todo 6), `storage/pglite.ts` and `pglite.test.ts` (the contract plus S7). The store still calls the wrappers, so `check` stays green.
3. ⬜ **Build:** the local storage. Files: `storage/local.ts` and `local.test.ts` (the contract plus S6).
4. ⬜ **Build:** the store over `ViewStorage`. Files: `stores/view-store.ts`, `view-store.test.ts` and `src/tests/helpers.ts` (S8, S9).
5. ⬜ **Build:** the move helper and the sidebar over local. Files: `storage/move.ts`, `move.test.ts` (S10) and `components.svelte.test.ts` (S11).
6. ⬜ **Build:** exports, peer, demo and docs. Files: `index.ts`, `types.ts` (the row types out), `package.json`, `demo/+page.svelte`, and the docs in Design 7.
7. ⬜ **Verify:** the five checks, the pass-rule searches and the demo pass (both storages, plus a reload).
8. ⬜ **Close:** the push, and comments on #6 and kit#70 (the interface, and the upsert and `aggregateFilters` notes), each on Jason's go.

Commits: one per build todo.

## Agents

| Part | Agent |
|---|---|
| Plan review r1 | `sertantai:plan-reviewer` (Fable), on Jason's direction, 2026-12-18: done (64k tokens), triaged above |
| Long check or test output | `sertantai:summariser` |

## Runs that write (each is Jason's go)

- `git push` to origin `main`
- Comments on #6 and kit#70

## Verification

- **`pnpm test:run`:** the contract on three storages, plus the store, move and component cases.
- **`pnpm check`, `pnpm lint`, `pnpm package`, `pnpm build`.**
- **The demo** (`pnpm dev`, `/demo`, then `/demo?storage=local`):
  - save a view, group it and set it as the default;
  - reload: over local it all persists, and over PGLite (in memory) it is fresh.

## Time box

About 6 hours.
