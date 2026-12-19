---
name: gridlite-views-store-api
description: "Complete ViewStoreBundle reference: initViewStore factory, the ViewStorage interface and its two storages, all reactive stores, all CRUD actions with types and examples. Use when you need the full API surface."
user-invocable: true
---

# Gridlite Views Store API

## initViewStore

```typescript
import {
  initViewStore,
  localStorageViewStorage,
  pgliteViewStorage
} from '@shotleybuilder/svelte-gridlite-views';

const viewStore = initViewStore(localStorageViewStorage(), 'my-grid-id');
// or, with views in PGLite:
const viewStore = initViewStore(pgliteViewStorage(db), 'my-grid-id');
```

| Param | Type | Description |
|---|---|---|
| `storage` | `ViewStorage` | Where the grid's views live: one of the two storages below, or your own |
| `gridId` | `string` | Unique identifier for this grid |

Returns a `ViewStoreBundle`, whose `gridId` is the id passed in (since 0.3.0; `ViewSidebar` uses it for its default `storageKey`). Throws if called on server (SSR).

Init runs the storage's `init` (for PGLite, the migrations), loads the grid's views and groups, then follows the storage's `watch`. Multiple grids get independent stores.

**Removed in 0.4.0:** `initViewStore(db, gridId)` with a PGLite instance. It now throws `initViewStore needs a ViewStorage…`: pass `pgliteViewStorage(db)`.

## ViewStorage

The store runs over a `ViewStorage` (since 0.3.0). Each method is keyed by grid id, returns a promise and never reaches another grid. The caller (the store) makes ids and timestamps.

**From plain Node** (since 0.4.1): `@shotleybuilder/svelte-gridlite-views/storage` exports `pgliteViewStorage`, `localStorageViewStorage`, `moveViews`, `runViewMigrations` and the storage types (`ViewStorage`, `ViewUpdates`, `GroupRecord`, `ColumnStateEntry`, `MoveResult`, `SavedView`, `ViewConfig`, `ViewGroup`). It has no components, so scripts, servers and tests without the Svelte plugin can load it. The root entry exports the same names too.

```typescript
interface ViewStorage {
  init?(): Promise<void>;                                     // e.g. migrations; awaited once
  watch?(gridId, onChange: () => void): Promise<() => void>;  // changes made elsewhere; resolves to unsubscribe

  loadViews(gridId): Promise<SavedView[]>;                    // sorted by name
  loadView(gridId, id): Promise<SavedView | null>;
  insertView(gridId, view: SavedView): Promise<SavedView>;    // stored as given, except isDefault (false)
  updateView(gridId, id, updates: ViewUpdates): Promise<void>; // name, description, config, originalQuery
  touchView(gridId, id): Promise<void>;                       // usageCount + 1; lastUsed and updatedAt now
  deleteView(gridId, id): Promise<void>;                      // and its column state
  setDefaultView(gridId, id): Promise<void>;                  // the grid's only default
  loadDefaultView(gridId): Promise<SavedView | null>;

  loadGroups(gridId): Promise<ViewGroup[]>;                   // sorted by sortOrder
  insertGroup(gridId, group: GroupRecord): Promise<ViewGroup>; // the next sortOrder
  renameGroup(gridId, id, name): Promise<void>;
  updateGroupIcon(gridId, id, icon: string | null): Promise<void>;
  deleteGroup(gridId, id): Promise<void>;                     // its views become ungrouped
  reorderGroups(gridId, orderedIds: string[]): Promise<void>; // sortOrder = index; unknown ids ignored
  moveViewToGroup(gridId, viewId, groupId: string | null): Promise<void>;

  // Required since 0.4.0; the same calls as svelte-gridlite-kit's QueryAdapter.
  loadColumnState(gridId, viewId?): Promise<ColumnStateEntry[]>;  // [] when none; by position (nulls last), then name
  saveColumnState(gridId, columns: ColumnStateEntry[], viewId?): Promise<void>; // replaces; one entry per column name
}
```

`ColumnStateEntry` is svelte-gridlite-kit's own type (`@shotleybuilder/svelte-gridlite-kit/adapter`): `{ name, visible, width, position, label }`. Without `viewId`, the calls read and write the grid's own state. A view's state needs no saved view of that id, and `deleteView` removes it.

`config.aggregateFilters` (since 0.4.0) is optional: a storage reads an empty list back as absent.

**What a storage must enforce, atomically** (so concurrent calls can't pass a limit), with these messages:

| Method | Refuses with |
|---|---|
| `insertView` | `View limit reached (50 views per grid)`, `A view named "<name>" already exists`, `Group not found in this grid` |
| `updateView` | `A view named "<name>" already exists` (resending the view's own name passes), `View not found in this grid` |
| `setDefaultView` | `View not found in this grid` |
| `insertGroup` | `Group limit reached (20 groups per grid)`, `A group named "<name>" already exists` |
| `renameGroup` | `A group named "<name>" already exists`, `Group not found in this grid` |
| `updateGroupIcon` | `Group not found in this grid` |
| `moveViewToGroup` | `View or group not found in this grid` |

`touchView`, `deleteView` and `deleteGroup` on an unknown id do nothing. The store checks name and description lengths and trims names before calling the storage.

### The two storages

| | `pgliteViewStorage(db)` | `localStorageViewStorage(prefix = 'gridlite-views')` |
|---|---|---|
| Keeps | `_gridlite_views`, `_gridlite_view_groups`, `_gridlite_column_state` (the first and last shared with svelte-gridlite-kit's PGLite adapter) | One JSON document per grid under `<prefix>:v1:<grid id>` |
| `init` | Runs `runViewMigrations(db)` | Throws `localStorage is not available` if it isn't |
| `watch` | Live queries on both tables, so writes from the kit or other code show | The window `storage` event, so other tabs' writes show |
| Column state | In svelte-gridlite-kit's `_gridlite_column_state`, as its adapter keeps it (the grid's own under `view_id = '__default__'`), so the kit and the views see the same state (since 0.4.0) | In the grid's document |
| Atomic by | One SQL statement per write (a column-state save: one transaction) | A synchronous read-check-write per call; across tabs the last write wins |
| Failures | — | An unreadable document reads as empty and refuses writes (`Saved views for this grid are unreadable (key …)`); a full quota gives `Saved views could not be stored: …` |

**Known issue (0.4.0 on):** a database first set up by views **0.0.1 or 0.1.0** (March 2026) still holds those versions' own `_gridlite_column_state`, which has no `grid_id` (#3). `pgliteViewStorage`'s `init` then fails with `column "grid_id" does not exist`, and the store never becomes ready. Databases set up by 0.2.0 or later, and new ones, are fine. Fix such a database before init: nothing ever read that table, so `DROP TABLE _gridlite_column_state` (or rename it, to keep its rows) and the migrations create the kit's table.

To copy views between storages, use `moveViews` (see the Recipes skill).

## Reactive Stores

| Store | Type | Description |
|---|---|---|
| `savedViews` | `Readable<SavedView[]>` | All views for this grid, sorted by name; refreshed after every write and on the storage's `watch` |
| `recentViews` | `Readable<SavedView[]>` | Views used in last 7 days, top 5, sorted by lastUsed desc |
| `activeViewId` | `Writable<string \| null>` | Currently selected view ID |
| `activeViewModified` | `Writable<boolean>` | Whether active view has unsaved changes |
| `activeView` | `Readable<SavedView \| null>` | Derived: full view object for activeViewId |
| `ready` | `Readable<boolean>` | True once the storage's `init`, the first load and its `watch` are done; stays false if init fails |
| `error` | `Readable<Error \| null>` | The initialization error if init failed; null otherwise |
| `savedGroups` | `Readable<ViewGroup[]>` | All groups for this grid, sorted by sortOrder; refreshed like `savedViews` |

```svelte
<script>
  const { savedViews, activeViewId, activeViewModified, activeView, ready } = viewStore;
</script>

{#if $ready}
  <p>{$savedViews.length} saved views</p>
  {#if $activeView}
    <p>Active: {$activeView.name} {$activeViewModified ? '(modified)' : ''}</p>
  {/if}
{/if}
```

## Actions

### save(input: SavedViewInput): Promise\<SavedView>

Create a new view. Returns the saved view with generated ID and timestamps.

```typescript
const view = await viewStore.actions.save({
  name: 'Engineering Team',
  description: 'Filtered to engineering department',
  config: currentConfig
});
// view.id is now set, and savedViews already holds it
```

### load(id: string): Promise\<SavedView | undefined>

Load a view: increments usageCount, updates lastUsed, sets activeViewId, clears activeViewModified.

```typescript
const view = await viewStore.actions.load(viewId);
if (view) {
  applyConfig(view.config); // Apply to your table
}
```

### update(id, updates): Promise\<void>

Update an existing view's name, description, config, or originalQuery. Clears activeViewModified.

```typescript
await viewStore.actions.update(viewId, {
  config: captureCurrentConfig()
});
```

### delete(id: string): Promise\<void>

Delete a view. Clears activeViewId if it was the deleted view.

```typescript
await viewStore.actions.delete(viewId);
```

### rename(id: string, newName: string): Promise\<void>

Rename a view.

```typescript
await viewStore.actions.rename(viewId, 'New Name');
```

### markModified(): void

Mark the active view as having unsaved changes. Call this when the user changes filters/sorting/columns.

```typescript
viewStore.actions.markModified();
```

### clearActive(): void

Clear the active view selection and modified state.

```typescript
viewStore.actions.clearActive();
```

### nameExists(name, excludeId?): Promise\<boolean>

Check if a view name already exists for this grid, in `savedViews`. Used for validation; the storage still enforces uniqueness on save.

```typescript
const exists = await viewStore.actions.nameExists('My View');
const existsExcludingSelf = await viewStore.actions.nameExists('My View', currentViewId);
```

### getStorageStats(): Promise\<{ count, limit, percentFull }>

Get storage usage, counted from `savedViews`. Limit is 50 views per grid.

```typescript
const stats = await viewStore.actions.getStorageStats();
// { count: 12, limit: 50, percentFull: 24 }
```

### setDefaultView(id: string): Promise\<void>

Set a view as the default for this grid. Clears any existing default.

```typescript
await viewStore.actions.setDefaultView(viewId);
```

### loadDefaultView(): Promise\<SavedView | undefined>

Load the default view for this grid (if one is set). Sets activeViewId.

```typescript
const defaultView = await viewStore.actions.loadDefaultView();
if (defaultView) {
  applyConfig(defaultView.config);
}
```

### waitForReady(): Promise\<void>

Wait for migrations and live queries to complete. Resolves at once if already ready; rejects with the error if initialization failed. Every async action waits for this itself, so calling an action before ready is safe.

```typescript
await viewStore.actions.waitForReady();
```

## Group Actions

The `groupActions` object on the store bundle provides CRUD for view groups.

### createGroup(input: ViewGroupInput): Promise\<ViewGroup>

Create a new group. Max 20 groups per grid.

```typescript
const group = await viewStore.groupActions.createGroup({ name: 'Safety Cases', icon: '🛡️' });
```

### renameGroup(id: string, newName: string): Promise\<void>

Rename an existing group. Name must be unique per grid; an unknown id throws `Group not found in this grid` (since 0.3.0).

```typescript
await viewStore.groupActions.renameGroup(groupId, 'Archived Views');
```

### updateGroupIcon(id: string, icon: string | null): Promise\<void>

Change or remove a group's icon. An unknown id throws `Group not found in this grid` (since 0.3.0).

```typescript
await viewStore.groupActions.updateGroupIcon(groupId, '📁');
```

### deleteGroup(id: string): Promise\<void>

Delete a group. Views in the group are moved to ungrouped (not deleted).

```typescript
await viewStore.groupActions.deleteGroup(groupId);
// Views that were in this group now have groupId = undefined
```

### reorderGroups(orderedIds: string[]): Promise\<void>

Reorder groups by passing an array of group IDs in the desired order.

```typescript
await viewStore.groupActions.reorderGroups([groupId3, groupId1, groupId2]);
```

### moveViewToGroup(viewId: string, groupId: string | null): Promise\<void>

Move a view into a group, or pass `null` to ungroup it.

```typescript
await viewStore.groupActions.moveViewToGroup(viewId, groupId);
await viewStore.groupActions.moveViewToGroup(viewId, null); // ungroup
```

### groupNameExists(name: string, excludeId?: string): Promise\<boolean>

Check if a group name already exists for this grid.

```typescript
const exists = await viewStore.groupActions.groupNameExists('Safety Cases');
```

## Group Validation Rules

| Rule | Enforced by | Error message |
|---|---|---|
| Name required (after trimming) | store: `createGroup`, `renameGroup` | `Group name is required` |
| Name ≤ 100 characters | store: `createGroup`, `renameGroup` | `Group name must be 100 characters or less` |
| 20 groups per grid | the storage, atomically (`insertGroup`) | `Group limit reached (20 groups per grid)` |
| Unique name per grid | the storage (in PGLite, the `UNIQUE (grid_id, name)` constraint, mapped to this message) | `A group named "<name>" already exists` |
| The group is in this grid | the storage (`renameGroup`, `updateGroupIcon`) | `Group not found in this grid` |

- **Delete behavior**: Views moved to ungrouped (in PGLite, FK ON DELETE SET NULL)

## Cleanup

```typescript
import { onDestroy } from 'svelte';

onDestroy(() => {
  viewStore.destroy(); // Stops the storage's watch (PGLite live queries, the storage listener)
});
```

## Validation Rules

| Rule | Enforced by | Error message |
|---|---|---|
| Name required (after trimming) | store: `save`, `update`, `rename` | `View name is required` |
| Name ≤ 100 characters | store: `save`, `update`, `rename` | `View name must be 100 characters or less` |
| Description ≤ 500 characters | store: `save`, `update` | `Description must be 500 characters or less` |
| 50 views per grid | the storage, atomically (`insertView`) | `View limit reached (50 views per grid)` |
| Unique name per grid | the storage, atomically (`insertView`, `updateView`); not a DB constraint for views | `A view named "<name>" already exists` |
| The view is in this grid | the storage (`updateView`, `setDefaultView`) | `View not found in this grid` |

Names are stored trimmed; an empty description is stored as none. Rows in the same `grid_id` written by svelte-gridlite-kit's adapter count toward the limit and the name check. Views stored before 0.3 that break a rule (a shared name, a long name) still load, delete and take config-only updates; a rename must meet the rules.
