---
name: gridlite-views-recipes
description: "Common integration patterns: svelte-gridlite-kit integration, multiple grids, default view auto-load, group management, leaving PGLite with moveViews, writing your own ViewStorage, migration from svelte-table-views-tanstack."
user-invocable: true
---

# Gridlite Views Recipes

## Integration with svelte-gridlite-kit

On PGLite, both libraries share a single instance (`pgliteViewStorage(db)`); on another adapter, use another storage. Map GridLite's `onStateChange` to a ViewConfig for saving:

```svelte
<script lang="ts">
  import { GridLite } from '@shotleybuilder/svelte-gridlite-kit';
  import {
    initViewStore,
    pgliteViewStorage,
    ViewSelector,
    SaveViewModal
  } from '@shotleybuilder/svelte-gridlite-views';
  import type { ViewConfig, SavedView } from '@shotleybuilder/svelte-gridlite-views';

  let viewStore = initViewStore(pgliteViewStorage(db), 'employees-grid');
  let showSaveModal = false;
  let capturedConfig: ViewConfig | null = null;

  // Map GridLite state to ViewConfig
  function captureConfig(gridState: any): ViewConfig {
    return {
      filters: gridState.filters ?? [],
      filterLogic: gridState.filterLogic ?? 'and',
      sorting: gridState.sorting ?? [],
      grouping: gridState.grouping ?? [],
      aggregateFilters: gridState.aggregateFilters ?? [],
      columnVisibility: gridState.columnVisibility ?? {},
      columnOrder: gridState.columnOrder ?? [],
      columnWidths: gridState.columnSizing ?? {},
      pageSize: gridState.pagination?.pageSize
    };
  }

  function handleViewSelected(e: CustomEvent<{ view: SavedView }>) {
    const cfg = e.detail.view.config;
    grid.setFilters(cfg.filters, cfg.filterLogic);
    grid.setSorting(cfg.sorting);
    grid.setGrouping(cfg.grouping);
  }

  let grid: GridLite;
</script>

<ViewSelector {viewStore} on:viewSelected={handleViewSelected} />

<GridLite
  bind:this={grid}
  {db}
  table="employees"
  onStateChange={(state) => viewStore.actions.markModified()}
  features={{ filtering: true, sorting: true, grouping: true }}
/>
```

## Multiple Grids with Independent View Stores

Each grid gets its own store scoped by `gridId`:

```typescript
const storage = pgliteViewStorage(db); // or localStorageViewStorage(); one can serve many grids
const employeeViews = initViewStore(storage, 'employees');
const productViews = initViewStore(storage, 'products');

// Views are completely independent — no cross-contamination
// Each has its own savedViews, activeViewId, etc.
```

Clean up both on destroy:

```typescript
onDestroy(() => {
  employeeViews.destroy();
  productViews.destroy();
});
```

## Default View Auto-Load on Mount

```typescript
onMount(async () => {
  viewStore = initViewStore(localStorageViewStorage(), 'my-grid');
  await viewStore.actions.waitForReady();

  // Auto-load default view if one exists
  const defaultView = await viewStore.actions.loadDefaultView();
  if (defaultView) {
    applyConfigToTable(defaultView.config);
    console.log('Loaded default view:', defaultView.name);
  }
});
```

## Persistent Database (IndexedDB)

With `pgliteViewStorage`, views survive page refreshes only when the PGLite instance is persistent (`localStorageViewStorage` always persists):

```typescript
// Ephemeral (in-memory, views lost on refresh)
const db = await PGlite.create({ extensions: { live } });

// Persistent (IndexedDB, views survive refresh)
const db = await PGlite.create('idb://my-app', { extensions: { live } });
```

## Migration from svelte-table-views-tanstack

Read existing views from the old library's localStorage key and save them through a new store (over any storage):

```typescript
import { initViewStore, localStorageViewStorage } from '@shotleybuilder/svelte-gridlite-views';

async function migrateViews(gridId: string) {
  const store = initViewStore(localStorageViewStorage(), gridId);
  await store.actions.waitForReady();

  // Read old views from localStorage
  const raw = localStorage.getItem('svelte-table-views-saved-views');
  if (!raw) return;

  const oldViews = JSON.parse(raw);
  for (const old of oldViews) {
    await store.actions.save({
      name: old.name,
      description: old.description,
      config: {
        filters: old.config.filters ?? [],
        filterLogic: 'and',
        sorting: old.config.sort ? [{ column: old.config.sort.columnId, direction: old.config.sort.direction }] : [],
        grouping: old.config.grouping?.map((g: string) => ({ column: g })) ?? [],
        columnVisibility: Object.fromEntries(old.config.columns.map((c: string) => [c, true])),
        columnOrder: old.config.columnOrder ?? [],
        columnWidths: old.config.columnWidths ?? {},
        pageSize: old.config.pageSize
      }
    });
  }

  // Clean up old storage
  localStorage.removeItem('svelte-table-views-saved-views');
}
```

### Key API changes

| svelte-table-views-tanstack | svelte-gridlite-views |
|---|---|
| `import { viewActions } from '...'` | `viewStore.actions` (from prop) |
| `import { savedViews } from '...'` | `viewStore.savedViews` (from prop) |
| `viewActions.save(input)` | `viewStore.actions.save(input)` |
| Global stores | Grid-scoped `ViewStoreBundle` |
| `TableConfig` type | `ViewConfig` type |
| `config.sort: SortConfig \| null` | `config.sorting: SortConfig[]` |
| `config.columns: string[]` | `config.columnVisibility: Record<string, boolean>` |
| `savedViewsReady` store | `viewStore.ready` store |

## Group Management

Create and manage view groups programmatically:

```typescript
const viewStore = initViewStore(localStorageViewStorage(), 'my-grid');
await viewStore.actions.waitForReady();

// Create groups
const safety = await viewStore.groupActions.createGroup({ name: 'Safety Cases', icon: '🛡️' });
const notices = await viewStore.groupActions.createGroup({ name: 'Notices', icon: '📋' });
const archived = await viewStore.groupActions.createGroup({ name: 'Archived', icon: '📦' });

// Move views into groups
await viewStore.groupActions.moveViewToGroup(viewId, safety.id);

// Ungroup a view
await viewStore.groupActions.moveViewToGroup(viewId, null);

// Rename and delete
await viewStore.groupActions.renameGroup(archived.id, 'Old Views');
await viewStore.groupActions.deleteGroup(archived.id); // views moved to ungrouped

// Reorder groups
await viewStore.groupActions.reorderGroups([notices.id, safety.id]);
```

### Seed Groups on First Load

```typescript
onMount(async () => {
  viewStore = initViewStore(localStorageViewStorage(), 'my-grid');
  await viewStore.actions.waitForReady();

  // Seed groups if none exist
  const groups = get(viewStore.savedGroups);
  if (groups.length === 0) {
    await viewStore.groupActions.createGroup({ name: 'Active', icon: '🟢' });
    await viewStore.groupActions.createGroup({ name: 'Archived', icon: '📦' });
  }
});
```

### Listen for Group Events on Sidebar

```svelte
<ViewSidebar
  {viewStore}
  on:viewSelected={(e) => applyConfig(e.detail.view.config)}
  on:groupCreated={(e) => console.log('Created group:', e.detail.group.name)}
  on:groupDeleted={(e) => console.log('Deleted group:', e.detail.id)}
  on:viewMoved={(e) => console.log('Moved view', e.detail.viewId, 'to group', e.detail.groupId)}
/>
```

## Leaving PGLite: `moveViews`

An app moving its grids off PGLite (for example to svelte-gridlite-kit's HTTP adapter) can copy its users' saved views into the new storage once:

```typescript
import {
  moveViews,
  pgliteViewStorage,
  localStorageViewStorage
} from '@shotleybuilder/svelte-gridlite-views';

const from = pgliteViewStorage(db);      // the old IndexedDB-backed PGLite
await from.init?.();                     // runs the migrations if the tables are older
const to = localStorageViewStorage();
await to.init?.();

const result = await moveViews(from, to, ['browse', 'glossary']);
// result.grids.browse = {
//   groups: { copied, merged, skipped },
//   views:  { copied, renamed, skipped },
//   errors: []           // e.g. ['View limit reached (50 views per grid)']
// }
```

- Ids, group links, usage counts and timestamps are kept. The view made default gets the move's time as its `updatedAt`.
- **Safe to re-run:** ids already in `to` are skipped, so run it on every start until you drop the old database.
- **Name clashes:** a group whose name `to` already has is merged into that group. A view whose name `to` already has (including views stored before 0.3 that share a name) is saved as `Name (2)`, `Name (3)`…
- **The default** is copied only if `to` has none for that grid.
- **A refusal** (a limit) is recorded in that grid's `errors`, and stops the rest of that grid. The other grids go on.
- **Column state:** the grid's own is copied only if `to` has none for that grid; each copied view's goes with it. `pgliteViewStorage` keeps it in svelte-gridlite-kit's `_gridlite_column_state` (since 0.4.0).
- **`from` is never changed.** Delete the old data yourself when you're ready.

## Your Own Storage

To keep views elsewhere, such as on your server, implement `ViewStorage` (full interface in the Store API skill). Server code and Node tests import the types and the shipped storages from `@shotleybuilder/svelte-gridlite-views/storage`, which has no Svelte components (since 0.4.1):

```typescript
import type { ViewStorage } from '@shotleybuilder/svelte-gridlite-views';

const serverStorage: ViewStorage = {
  loadViews: (gridId) => api.get(`/views/${gridId}`),
  insertView: (gridId, view) => api.post(`/views/${gridId}`, view),
  // …every required method
};

const viewStore = initViewStore(serverStorage, 'my-grid');
```

Rules your storage must keep:

- **Grid scope:** every method acts only on its `gridId`.
- **The limits and names, atomically:** 50 views and 20 groups per grid, and unique view and group names. Use the Store API skill's messages, which the components show to users.
- **Not found:** `updateView`, `setDefaultView`, `renameGroup`, `updateGroupIcon` and `moveViewToGroup` throw on an unknown id. `touchView`, `deleteView` and `deleteGroup` do nothing.
- **Store records as given:** ids and timestamps come from the caller. `insertView` stores `isDefault` as false, and `insertGroup` assigns the next `sortOrder`.
- **`deleteGroup`** ungroups its views. **`deleteView`** removes the view's column state and, if it was the default, leaves none.
- **Column state** (required since 0.4.0): `loadColumnState` returns `[]` when none is saved, sorted by position (nulls last) then name; `saveColumnState` replaces the state, keeping one entry per column name.
- **Aggregate filters:** an empty `config.aggregateFilters` reads back as absent.
- **Optional:**
  - `init` (setup, awaited once);
  - `watch` (call `onChange` when another writer changes the grid).

The store refreshes from the storage after every write, so `watch` only matters for changes made elsewhere.

**localStorage and several tabs:** `localStorageViewStorage` keeps each grid in one document. A write in one tab shows in the others through the `storage` event. Two tabs writing the same grid at the same moment: the last write wins.

## Cleanup Pattern

```svelte
<script>
  import { onMount, onDestroy } from 'svelte';

  let viewStore: ViewStoreBundle | null = null;

  onMount(async () => {
    viewStore = initViewStore(pgliteViewStorage(db), 'my-grid');
    await viewStore.actions.waitForReady();
  });

  onDestroy(() => {
    viewStore?.destroy(); // Stops the storage's watch (live queries, the storage listener)
  });
</script>
```
