---
name: gridlite-views-store-api
description: "Complete ViewStoreBundle reference: initViewStore factory, all reactive stores, all CRUD actions with types and examples. Use when you need the full API surface."
user-invocable: true
---

# Gridlite Views Store API

## initViewStore

```typescript
import { initViewStore } from '@shotleybuilder/svelte-gridlite-views';

const viewStore = initViewStore(db, 'my-grid-id');
```

| Param | Type | Description |
|---|---|---|
| `db` | `PGliteWithLive` | PGLite instance with live extension |
| `gridId` | `string` | Unique identifier for this grid |

Returns a `ViewStoreBundle`, whose `gridId` is the id passed in (since 0.3.0; `ViewSidebar` uses it for its default `storageKey`). Throws if called on server (SSR).

Runs migrations automatically on first call. Multiple grids get independent stores.

## Reactive Stores

| Store | Type | Description |
|---|---|---|
| `savedViews` | `Readable<SavedView[]>` | All views for this grid, live query backed, sorted by name |
| `recentViews` | `Readable<SavedView[]>` | Views used in last 7 days, top 5, sorted by lastUsed desc |
| `activeViewId` | `Writable<string \| null>` | Currently selected view ID |
| `activeViewModified` | `Writable<boolean>` | Whether active view has unsaved changes |
| `activeView` | `Readable<SavedView \| null>` | Derived: full view object for activeViewId |
| `ready` | `Readable<boolean>` | True after migrations + live queries are set up; stays false if init fails |
| `error` | `Readable<Error \| null>` | The initialization error if init failed; null otherwise |
| `savedGroups` | `Readable<ViewGroup[]>` | All groups for this grid, live query backed, sorted by sortOrder |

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
// view.id is now set, savedViews store auto-updates via live query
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

Check if a view name already exists for this grid. Used for validation.

```typescript
const exists = await viewStore.actions.nameExists('My View');
const existsExcludingSelf = await viewStore.actions.nameExists('My View', currentViewId);
```

### getStorageStats(): Promise\<{ count, limit, percentFull }>

Get storage usage. Limit is 50 views per grid.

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

Rename an existing group. Name must be unique per grid.

```typescript
await viewStore.groupActions.renameGroup(groupId, 'Archived Views');
```

### updateGroupIcon(id: string, icon: string | null): Promise\<void>

Change or remove a group's icon.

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
| 20 groups per grid | db layer, atomically (`createGroup`) | `Group limit reached (20 groups per grid)` |
| Unique name per grid | DB `UNIQUE (grid_id, name)`, mapped by the store | `A group named "<name>" already exists` |

- **Delete behavior**: Views moved to ungrouped (FK ON DELETE SET NULL)

## Cleanup

```typescript
import { onDestroy } from 'svelte';

onDestroy(() => {
  viewStore.destroy(); // Unsubscribes live queries
});
```

## Validation Rules

| Rule | Enforced by | Error message |
|---|---|---|
| Name required (after trimming) | store: `save`, `update`, `rename` | `View name is required` |
| Name ≤ 100 characters | store: `save`, `update`, `rename` | `View name must be 100 characters or less` |
| Description ≤ 500 characters | store: `save`, `update` | `Description must be 500 characters or less` |
| 50 views per grid | db layer, atomically (`saveView`) | `View limit reached (50 views per grid)` |
| Unique name per grid | db layer, atomically (`saveView`, `updateView`); not a DB constraint for views | `A view named "<name>" already exists` |
| The view is in this grid | db layer (`updateView`, `setDefaultView`) | `View not found in this grid` |

Names are stored trimmed; an empty description is stored as none. Rows in the same `grid_id` written by svelte-gridlite-kit's adapter count toward the limit and the name check. Views stored before 0.3 that break a rule (a shared name, a long name) still load, delete and take config-only updates; a rename must meet the rules.
