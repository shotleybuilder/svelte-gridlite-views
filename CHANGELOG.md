# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.1] - 2026-12-19

### Added

- A component-free entry point, `@shotleybuilder/svelte-gridlite-views/storage`. It exports `pgliteViewStorage`, `localStorageViewStorage`, `moveViews`, `runViewMigrations` and the storage types, so plain Node (scripts, servers, tests without the Svelte plugin) can import them. The root entry, which also loads the components, is unchanged. `pnpm package` checks the entry in plain Node (#14).

## [0.4.0] - 2026-12-19

Saved views use svelte-gridlite-kit's own types, and every storage keeps column state, PGLite's included, so the kit's HTTP adapter can persist through a `ViewStorage` (kit#70). The removals 0.3.0 announced are made. Breaking: svelte-gridlite-kit is a peer dependency now; see Changed and Removed (#13).

### Known issue

- On a database first set up by views 0.0.1 or 0.1.0, `pgliteViewStorage`'s `init` fails with `column "grid_id" does not exist`. Those versions created their own `_gridlite_column_state`, without `grid_id` (#3), and the new table creation skips it. Drop that table before init: nothing ever read it. Databases from 0.2.0 on are fine. The Store API guide has the details.

### Added

- `pgliteViewStorage` keeps column state, in svelte-gridlite-kit's `_gridlite_column_state` table. The table is created if missing, with the kit's shape, and read and written as the kit's PGLite adapter does it (the grid's own state is `view_id = '__default__'`). A grid and its views over one database share the same column state. Deleting a view deletes its column state, in the same statement (#13).
- `ViewConfig.aggregateFilters?: AggregateFilter[]`: the grid's HAVING filters on grouped rows. PGLite stores them in `_gridlite_views.aggregate_filters`, the kit's column, which the migrations add if it's missing. An empty list reads back as absent (#13).
- The kit's types, re-exported: `FilterNode`, `FilterGroup`, `FilterOperator`, `AggregateFilter`, `AggregateFilterOperator` and `AggregateFunction`, beside `FilterCondition`, `FilterLogic`, `SortConfig`, `GroupConfig` and `AggregationConfig` (#13).

### Changed

- **Peer dependency:** `@shotleybuilder/svelte-gridlite-kit` `^0.14.0 || ^1.0.0-rc.1`, required. The package imports only its types, but its `.d.ts` files need it (#13).
- The filter, sort, group and aggregate types are the kit's own, no longer copies, which had drifted. Breaking for types only; stored configs don't change (#13):
  - `ViewConfig.filters` is `FilterNode[]`: conditions and nested groups (`{ id, logic, children }`), as the grid's filter builder makes them;
  - `FilterCondition.operator` is the kit's `FilterOperator` union, not `string`, and conditions may carry `valueColumn` and `intervalOffset`;
  - `AggregationConfig` may carry `alias`.
- `ColumnStateEntry` is the kit's type (`@shotleybuilder/svelte-gridlite-kit/adapter`), re-exported (#13).
- `ViewStorage.loadColumnState` and `saveColumnState` are required, with the same signatures as the kit's `QueryAdapter`. `loadColumnState` sorts by `position` (nulls last), then name. `saveColumnState` replaces the state, keeping one entry per column name. An app's own storage must add them (#13).
- `moveViews` always copies column state: the grid's own, if the target has none, and each copied view's (#13).

### Removed

- `initViewStore(db, gridId)` with a PGLite instance, deprecated in 0.3.0. It now throws `initViewStore needs a ViewStorage…`: pass `pgliteViewStorage(db)` (#13).
- `ViewSidebar`'s 0.2 colour variables (`--sidebar-bg`, `--text-primary`, `--hover-bg`…), deprecated in 0.3.0. Set the `--gl-*` tokens; the Components guide maps each old variable to its token. `--sidebar-font` stays (#13).

## [0.3.0] - 2026-12-18

Saved views no longer need PGLite: the view store runs over a storage interface, with PGLite, localStorage or your own storage behind it. The components theme with svelte-gridlite-kit's `--gl-*` tokens (dark mode) and no longer need Tailwind. Breaking for code that imported the low-level db functions, or that relied on the store not enforcing its limits; see Changed and Removed. `initViewStore(db, gridId)` still works, deprecated.

### Added

- Theming: all three components read svelte-gridlite-kit's `--gl-*` custom properties, with the 0.2 colours as fallbacks. One map themes the grid and the views alike, for example for dark mode, and the kit's `.gridlite-dark` works too. Light apps see no change (#5).
- A storage interface, `ViewStorage`: the view store now runs over it, so saved views no longer need PGLite. Pass `initViewStore(storage, gridId)` one of the two storages below, or your own (for example your server); `ViewStorage` names the rules a storage must keep (#6).
  - `pgliteViewStorage(db)`: today's `_gridlite_views` and `_gridlite_view_groups` tables and migrations, with live queries for writes made elsewhere. The tables don't change.
  - `localStorageViewStorage(prefix)`: one versioned JSON document per grid, with column state too; other tabs' writes show through the `storage` event.
- `moveViews(from, to, gridIds)`: copies saved views, groups, the default and (when both storages keep it) column state from one storage to another, keeping ids, usage and timestamps. It's for apps leaving PGLite. Safe to re-run; clashing names are merged (groups) or numbered (views); `from` is untouched (#6).
- The types `ViewStorage`, `ViewUpdates`, `GroupRecord`, `ColumnStateEntry` (the same shape as svelte-gridlite-kit's) and `MoveResult` (#6).
- `gridId` on the view store: the id passed to `initViewStore` (#12).
- Keyboard paths in `ViewSidebar`: a "Move to group" list on each view, and Move up / Move down on each group, making the same calls as drag-and-drop (#12).
- `error` on the view store: a readable `Error | null` holding the initialization error, if init failed (#11).

### Changed

- `ViewSelector` and `SaveViewModal` style themselves with scoped CSS instead of Tailwind utility classes. They no longer depend on the app's Tailwind build (#5).
- `initViewStore`'s first argument is a `ViewStorage` (#6).
- `@electric-sql/pglite` is an optional peer dependency, needed only for `pgliteViewStorage` (#6).
- The store keeps its own copy of the grid's views and groups, refreshed after each write and on the storage's `watch`. `recentViews`, `nameExists` and `getStorageStats` read that copy (#6).
- `groupActions.renameGroup` and `updateGroupIcon` throw `Group not found in this grid` for an id that isn't in the grid; they used to do nothing (#6).
- `ViewStoreBundle.gridId` is required, so a hand-built bundle (a test fake) must add it (#12).
- `ViewSidebar`'s default `storageKey` is per grid (`view-sidebar-state:<gridId>`), so two grids' sidebars no longer overwrite each other's pins and collapsed groups. State saved under the old shared default is carried over once (#12).
- `viewSelected` (ViewSelector and ViewSidebar) fires only once the view has loaded, with the loaded view; a view that no longer exists or fails to load shows a message instead (#12).
- The components show the store's error messages inline, including a failed initialization (`Saved views are unavailable: …`); refused renames keep their input open; `ViewSelector` no longer uses `alert()` (#12).
- The store enforces its limits, whatever calls it. They used to be checked only in `SaveViewModal`, so Duplicate, Rename or a direct `actions.save` could pass them. Breaking actions now reject with a clear message (#11):
  - 50 views and 20 groups per grid, checked atomically by the db layer;
  - names of 1–100 characters and descriptions of up to 500, checked by the store;
  - unique view and group names per grid.
- Names are stored trimmed, and an empty description is stored as none (#11).
- `actions.update` and `setDefaultView` throw `View not found in this grid` for an id that isn't in the grid (#11).
- Every async action waits for initialization, so calling one before ready is safe (#11).
- The store no longer logs every action to the console; warnings and errors remain (#11).

### Deprecated

- `ViewSidebar`'s 0.2 colour variables (`--sidebar-bg`, `--text-primary`, `--hover-bg`…). They still work in 0.3.x, read before their `--gl-*` token, and are removed in 0.4.0. The Components guide maps each one to its token (#5).
- `initViewStore(db, gridId)` with a PGLite instance: it still works in 0.3.x, wrapped in `pgliteViewStorage(db)`, with a one-time console warning. Pass `pgliteViewStorage(db)` instead; the overload is removed in 0.4.0 (#6).

### Removed

- The low-level db functions (`saveView`, `loadView`, `loadViews`, `deleteView`, `loadDefaultView`, `setDefaultView`, `createGroup`, `renameGroup`, `deleteGroup`, `reorderGroups`, `moveViewToGroup`) and the row types `ViewRow` and `ViewGroupRow`. Use the store's actions, or a `ViewStorage`. `runViewMigrations` stays (#6).

### Fixed

- In an app that doesn't run Tailwind over the package, `ViewSelector`'s dropdown had no position or background and its row actions always showed, and `SaveViewModal` had no overlay. `SaveViewModal`'s scrim used `bg-opacity-50`, which Tailwind v4 dropped (#5).
- `SaveViewModal`: Ctrl+Enter twice saved two views and fired `save` twice, and Escape mid-save closed the modal while the save still landed. Focus now moves into the dialog, stays there, and returns on close; two mounted modals no longer share element ids (#12).
- `ViewSelector`: Enter on a focused button no longer loads the highlighted view; the highlight follows its view when the list re-sorts; buttons are named and reachable by keyboard; duplicate names fit 100 characters (#12).
- `ViewSidebar`: the view count no longer goes stale; the group header is a real button, so Enter on Rename no longer also collapses the group; actions are reachable by keyboard; drops on fallback groups no longer reject unhandled (#12).
- Timestamps (`lastUsed`, `createdAt`, `updatedAt`) are ISO strings, as typed, and correct in every time zone. They used to be `Date` objects shifted by the browser's UTC offset, for example 5 hours late in New York (#11).
- `destroy()` during initialization no longer leaves live queries running (#11).
- Concurrent `setDefaultView` calls can't leave two defaults, and concurrent `reorderGroups` calls can't mix their orders (#11).

## [0.2.2] - 2026-12-18

For apps that share a PGLite database with svelte-gridlite-kit's pglite adapter, this release makes saved views safe beside it.

### Fixed

- Views and groups are now read, changed and deleted only within their own grid. With svelte-gridlite-kit's adapter a view id is unique only per grid, so deleting a view could also delete another grid's view with the same id, and setting a default could leave another grid with two (#7).
- `runViewMigrations` no longer fails on a `_gridlite_views` table that svelte-gridlite-kit created first. It used to build the `last_used` index before adding the column (#8).
- Docs: the `viewSelected` example reads `e.detail.view.config`. The Update example calls `update(id, { config })`; a bare config used to save nothing and still clear the modified flag. Every snippet uses `await PGlite.create(...)`, with no `as any` (#9).

### Changed

- **Breaking, for callers of the low-level db functions only:** they take the grid after `db`: `loadView(db, gridId, id)`, `deleteView(db, gridId, id)`, `renameGroup(db, gridId, id, name)`, `deleteGroup(db, gridId, id)`, `reorderGroups(db, gridId, ids)` and `moveViewToGroup(db, gridId, viewId, groupId)`. `moveViewToGroup` throws if the view or the group is not in that grid. The store and the components are unchanged. An old call now matches nothing, so it changes nothing rather than the wrong row. These functions will be removed in 0.3.0 (#7).
- A failed initialization now makes `actions.waitForReady()` reject with the error, and `ready` stays false. Before, the store reported ready with empty lists and no live updates (#8).
- Peer dependencies: `svelte` `^5.0.0` (was `^4.0.0 || ^5.0.0`; the components need Svelte 5), and `@electric-sql/pglite` `>=0.5.0 <0.7.0` (was `>=0.2.0`; the range svelte-gridlite-kit's adapter supports) (#10).

## [0.2.1] - 2026-03-14

### Fixed

- ViewSidebar: active view indicator too subtle (#4) — added left accent border and increased background contrast on selected view item

## [0.2.0] - 2026-03-13

### Added

- **Persisted group management** — groups are now first-class entities stored in PGLite (`_gridlite_view_groups` table)
- `group_id` column on `_gridlite_views` with FK constraint (`ON DELETE SET NULL` — deleting a group ungroups views, never deletes them)
- `savedGroups` reactive store on `ViewStoreBundle` (live query backed, ordered by `sort_order`)
- `groupActions` on `ViewStoreBundle`: `createGroup`, `renameGroup`, `updateGroupIcon`, `deleteGroup`, `reorderGroups`, `moveViewToGroup`, `groupNameExists`
- `groupId` field on `SavedView` (nullable — ungrouped is valid)
- New types: `ViewGroupRow`, `ViewGroupInput`, `GroupActions`
- New SQL CRUD module: `src/lib/db/groups.ts`
- ViewSidebar: inline group creation (+ button in header), group rename/delete on hover, drag-and-drop views between groups, drag-and-drop group reordering
- ViewSidebar: new events — `groupCreated`, `groupDeleted`, `groupRenamed`, `viewMoved`
- ViewSidebar: drop target highlighting with CSS custom properties (`--drop-target-bg`, `--drop-target-border`)
- Demo app seeds 3 sample groups on first load
- Exported group DB functions: `createGroup`, `renameGroup`, `deleteGroup`, `reorderGroups`, `moveViewToGroup`

### Changed

- `ViewGroup` interface enriched with `gridId`, `sortOrder`, `createdAt`, `updatedAt` (was minimal `id`/`name`/`icon`/`order`)
- ViewSidebar `groups` prop is now a fallback — store-driven groups (`savedGroups`) take precedence when present
- ViewSidebar `viewsByGroup` now uses actual `view.groupId` (was a stub routing all views to ungrouped)
- ViewSidebar group headers changed from `<button>` to `<div role="button">` to allow nested action buttons without a11y violations
- `ViewRow` type now includes `group_id: string | null`

### Fixed

- Nested button a11y warnings in ViewSidebar group headers
- Missing ARIA roles on drag-and-drop containers
- **`_gridlite_column_state` schema conflict** (#3) — removed table creation from views migrations; this table is owned by `svelte-gridlite-kit` and the incompatible schemas caused `column "grid_id" does not exist` errors when both packages were used together

## [0.1.0] - 2026-03-13

### Added

- `ViewSidebar` component — persistent sidebar panel for browsing and managing saved views, as an alternative to the `ViewSelector` dropdown
- `ViewGroup` type for organizing views into collapsible groups in the sidebar
- Sidebar features: search, pinned views, inline rename, set default, delete, storage stats, CSS custom properties theming
- Demo app updated with sidebar + toggle button alongside ViewSelector

## [0.0.1] - 2025-03-13

### Added

- `initViewStore(db, gridId)` factory returning grid-scoped `ViewStoreBundle` with 6 reactive stores and 11 CRUD actions
- `ViewSelector` component — dropdown for selecting, renaming, duplicating, and deleting saved views
- `SaveViewModal` component — modal for saving new views with name, description, and config summary
- PGLite persistence layer with `_gridlite_views` SQL table
- Live query-backed stores (`savedViews`, `recentViews`) for automatic reactivity
- Idempotent migration runner (`runViewMigrations`)
- Low-level SQL functions: `saveView`, `loadView`, `loadViews`, `updateView`, `deleteView`, `touchViewUsage`, `setDefaultView`, `loadDefaultView`, `nameExists`, `getViewCount`
- Default view support (`setDefaultView` / `loadDefaultView`)
- Storage stats and 50-view limit per grid
- Full TypeScript types: `ViewConfig`, `SavedView`, `ViewStoreBundle`, `ViewActions`, `FilterCondition`, `SortConfig`, `GroupConfig`, `AggregationConfig`
- Demo app (`src/routes/demo/`) with filter presets, column visibility toggles, storage stats, and default view auto-load
- Development scripts (`scripts/development/start.sh`, `stop.sh`)
- Claude Code skills (quick-start, store-api, components, view-crud, recipes)
- Claude Code commands (create-github-issue, session-start, session-end)

### Notes

- Forked from [svelte-table-views-tanstack](https://github.com/shotleybuilder/svelte-table-views-tanstack) v0.1.7
- Replaces TanStack DB with PGLite as the persistence layer
- Stores are prop-based (not global) — each grid gets its own `ViewStoreBundle`
- Consumer provides the PGLite instance; the library does not create its own database

[Unreleased]: https://github.com/shotleybuilder/svelte-gridlite-views/compare/v0.4.1...HEAD
[0.4.1]: https://github.com/shotleybuilder/svelte-gridlite-views/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/shotleybuilder/svelte-gridlite-views/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/shotleybuilder/svelte-gridlite-views/compare/v0.2.2...v0.3.0
[0.2.2]: https://github.com/shotleybuilder/svelte-gridlite-views/releases/tag/v0.2.2
[0.2.0]: https://github.com/shotleybuilder/svelte-gridlite-views/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/shotleybuilder/svelte-gridlite-views/compare/v0.0.1...v0.1.0
[0.0.1]: https://github.com/shotleybuilder/svelte-gridlite-views/releases/tag/v0.0.1
