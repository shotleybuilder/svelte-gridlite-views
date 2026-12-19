---
name: gridlite-views-components
description: "ViewSelector, ViewSidebar & SaveViewModal component reference: props, events, keyboard shortcuts, Update vs Save New pattern, group management, drag-and-drop, theming with the --gl-* tokens (dark mode). Use when integrating or theming view UI components."
user-invocable: true
---

# Gridlite Views Components

## ViewSelector

Dropdown for browsing, selecting, renaming, duplicating, and deleting saved views.

### Props

| Prop | Type | Description |
|---|---|---|
| `viewStore` | `ViewStoreBundle` | Required. Store bundle from `initViewStore()` |

### Events

| Event | Detail | Description |
|---|---|---|
| `viewSelected` | `{ view: SavedView }` | Fired when a selected view has loaded, with the loaded view. Not fired when the view no longer exists or the load fails: the dropdown shows the message instead |
| `deleteView` | `{ id: string }` | Fired after a view is deleted |

### Usage

```svelte
<ViewSelector
  {viewStore}
  on:viewSelected={(e) => applyConfig(e.detail.view.config)}
  on:deleteView={(e) => console.log('Deleted:', e.detail.id)}
/>
```

### Features

- **Search**: Type-ahead filter over view names
- **Recent views**: Top 5 views used in last 7 days
- **All views**: Alphabetically sorted, with filter/usage count
- **Keyboard navigation**: opening focuses the search box; Arrow Up/Down there move the highlight (it follows the view, not the position), Enter loads it. Tab reaches every row's buttons, which show on keyboard focus as on hover. Escape closes and returns focus to the trigger, which has `aria-expanded`
- **Inline rename**: Click pencil icon, Enter to confirm, Escape to cancel. A name the store refuses keeps the input open with its message
- **Duplicate**: Creates "(Copy)", "(Copy 2)"… with the name cut to fit 100 characters
- **Errors**: a failed load, rename, delete or duplicate shows its message in the dropdown (no `alert()`). If the store failed to initialize, the dropdown shows `Saved views are unavailable: <message>`
- **Delete**: Confirmation dialog before deletion
- **Active view indicator**: Highlighted with indigo background
- **Modified indicator**: Asterisk shown when active view has unsaved changes

### Trigger Button Display

- No active view: Shows "Saved Views"
- Active view: Shows view name in bold
- Modified: Shows asterisk (*) next to name

---

## SaveViewModal

Modal dialog for saving a new view with name, description, and config summary.

### Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `viewStore` | `ViewStoreBundle` | required | Store bundle from `initViewStore()` |
| `open` | `boolean` | `false` | Controls modal visibility (bindable) |
| `config` | `ViewConfig` | required | The view configuration to save |
| `originalQuery` | `string \| undefined` | `undefined` | Optional NL query for reference |

### Events

| Event | Detail | Description |
|---|---|---|
| `save` | `{ id: string; name: string }` | Fired after successful save |

### Usage

```svelte
<script>
  let showSaveModal = false;
  let capturedConfig: ViewConfig | null = null;

  function openSaveModal() {
    capturedConfig = captureCurrentConfig();
    showSaveModal = true;
  }
</script>

<button on:click={openSaveModal}>Save View</button>

{#if showSaveModal && capturedConfig}
  <SaveViewModal
    {viewStore}
    bind:open={showSaveModal}
    config={capturedConfig}
    on:save={(e) => console.log('Saved:', e.detail.name)}
  />
{/if}
```

### Validation

- Name is required, max 100 characters
- Description is optional, max 500 characters
- Duplicate name check (per grid)
- Storage limit check (50 views)
- The store enforces the same rules; a save it refuses shows the store's message (e.g. `View limit reached (50 views per grid)`)
- While a save is in flight, another save, Escape, Cancel and outside clicks are ignored, so the `save` event fires once
- If the store failed to initialize, the modal shows `Saved views are unavailable: <message>` and Save is disabled

### Keyboard Shortcuts

- `Escape` — Cancel and close (anywhere on the page while open)
- `Ctrl+Enter` (or `Cmd+Enter`) — Save
- Opening focuses the name field; Tab and Shift+Tab stay inside the dialog; closing returns focus to where it was

### Config Summary

The modal displays what's being saved: active filter count, sort rules, visible column count, column widths and page size.

---

## Update vs Save New Pattern

When a user modifies an active view, show a split button:

```svelte
<script>
  $: activeViewId = viewStore.activeViewId;
  $: activeViewModified = viewStore.activeViewModified;
</script>

{#if $activeViewId && $activeViewModified}
  <!-- Split button: Update existing | Save as new -->
  <button on:click={handleUpdateView}>Update View</button>
  <button on:click={handleSaveNew}>Save New</button>
{:else}
  <button on:click={handleSaveNew}>Save View</button>
{/if}
```

```typescript
async function handleUpdateView() {
  const id = get(viewStore.activeViewId);
  if (!id) return;
  await viewStore.actions.update(id, { config: captureCurrentConfig() });
}

function handleSaveNew() {
  capturedConfig = captureCurrentConfig();
  showSaveModal = true;
}
```

---

## ViewSidebar

Persistent always-visible panel for browsing and managing saved views. Alternative to ViewSelector — same `viewStore` prop, same `viewSelected` event. Use one or both.

### Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `viewStore` | `ViewStoreBundle` | required | Store bundle from `initViewStore()` |
| `groups` | `ViewGroup[]` | `[]` | Optional grouping for views |
| `storageKey` | `string` | `'view-sidebar-state:<gridId>'` | localStorage key for pinned views and collapsed groups. The default is per grid (since 0.3.0); state a sidebar saved under the old shared default `'view-sidebar-state'` is carried over once |
| `isDocked` | `boolean` | `true` | Show/hide the sidebar |
| `width` | `number` | `260` | Sidebar width in pixels |
| `showSearch` | `boolean` | `true` | Toggle search input |
| `showPinned` | `boolean` | `true` | Toggle pinned views section |
| `searchPlaceholder` | `string` | `'Search views...'` | Search input placeholder |

### Events

| Event | Detail | Description |
|---|---|---|
| `viewSelected` | `{ view: SavedView }` | Fired when a selected view has loaded, with the loaded view (matches ViewSelector) |
| `deleteView` | `{ id: string }` | Fired after a view is deleted (matches ViewSelector) |
| `pin` | `{ view: SavedView, isPinned: boolean }` | Fired when view is pinned/unpinned |
| `groupToggle` | `{ group: ViewGroup, isCollapsed: boolean }` | Fired when group is collapsed/expanded |
| `groupCreated` | `{ group: ViewGroup }` | Fired after a new group is created |
| `groupDeleted` | `{ id: string }` | Fired after a group is deleted |
| `groupRenamed` | `{ id: string, name: string }` | Fired after a group is renamed |
| `viewMoved` | `{ viewId: string, groupId: string \| null }` | Fired after a view is moved to a group (or ungrouped) |

### Usage

```svelte
<script>
  import { ViewSidebar } from '@shotleybuilder/svelte-gridlite-views';
  import type { ViewGroup } from '@shotleybuilder/svelte-gridlite-views';

  const groups: ViewGroup[] = [];  // flat list, or define groups
  let showSidebar = true;
</script>

<div style="display: flex; height: 100vh;">
  <ViewSidebar
    {viewStore}
    {groups}
    isDocked={showSidebar}
    on:viewSelected={(e) => applyConfig(e.detail.view.config)}
  />
  <main style="flex: 1;">
    <!-- table content -->
  </main>
</div>
```

### ViewGroup Type

```typescript
interface ViewGroup {
  id: string;
  gridId: string;
  name: string;
  icon?: string;
  isCollapsed?: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}
```

### Features

- **Search**: Filter views by name and description
- **Pinned views**: Pin frequently used views to the top (persisted to localStorage)
- **Collapsible groups**: Organize views into named groups with counts
- **Persisted groups**: Groups kept by the store's `ViewStorage` (PGLite, localStorage or your own), refreshed after each change
- **Group CRUD**: Create, rename, and delete groups inline in the sidebar
- **Drag-and-drop**: Drag views between groups (native HTML5 API, no deps)
- **Inline rename**: Click pencil icon, Enter to confirm, Escape to cancel. A name the store refuses keeps the input open with its message
- **Errors**: any failed action shows its message under the header until the next action. If the store failed to initialize, that line reads `Saved views are unavailable: <message>` and no views are listed
- **Keyboard**: every action button is reachable by Tab (they show on focus as on hover) and named after its target, e.g. `Delete "Q3 audit"`
- **Set default**: Star icon to mark a view as default
- **Delete**: Trash icon with confirmation dialog
- **Active view highlighting**: Selected view shown in blue
- **Modified indicator**: Asterisk (*) when active view has unsaved changes
- **Storage stats**: Shows X/50 views in header, following every save and delete
- **Theming**: the `--gl-*` tokens shared with svelte-gridlite-kit (see Theming below)

### Group Management

Groups are persisted by the store's storage via `savedGroups` store and `groupActions` on the ViewStoreBundle. The sidebar provides inline UI for all group operations:

- **Create group**: "+" button in sidebar header opens an inline input row
- **Collapse**: the group name is a button with `aria-expanded`
- **Rename group**: Pencil icon on group header hover or focus, inline editing
- **Delete group**: Trash icon on group header hover or focus, confirm dialog (views moved to ungrouped)
- **Reorder**: Move up / Move down buttons on the group header (disabled at the ends), or drag a group
- **Backward compatibility**: Static `groups` prop still accepted as fallback when `savedGroups` is empty

### Drag-and-Drop

Views can be dragged between groups using native HTML5 drag-and-drop:

- **Drag views**: Each view item is draggable — grab and drop onto a group
- **Drop targets**: Group containers and the "Ungrouped" section accept drops
- **Visual feedback**: Drop targets highlight with dashed border during drag
- **Ungroup**: Drop a view onto the "Ungrouped" section to remove from group
- **Events**: `viewMoved` event fires after each drag-and-drop operation
- **Without a mouse**: each view row in a group or Ungrouped has a "Move to group" button listing the other groups (and Ungrouped); picking one moves the view and fires `viewMoved`, as a drop does
- **Fallback groups** (the `groups` prop) aren't stored, so they take no drops and show no move or reorder controls

### From 0.2's sidebar variables

0.2's sidebar-only colour variables were deprecated in 0.3 and removed in 0.4.0: `ViewSidebar` no longer reads them. If your app still sets them, map the `--gl-*` tokens instead:

| 0.2 variable | `--gl-*` token |
|---|---|
| `--sidebar-bg` | `--gl-bg` (popovers), `--gl-bg-subtle` (the panel) |
| `--sidebar-border` | `--gl-border` |
| `--text-primary`, `--text-secondary` | `--gl-text`, `--gl-text-secondary` |
| `--text-muted` | `--gl-text-muted`, `--gl-text-subtle` (the faintest text) |
| `--hover-bg` | `--gl-bg-muted` |
| `--input-bg`, `--input-border` | `--gl-bg`, `--gl-border-strong` |
| `--focus-color`, `--focus-ring` | `--gl-accent`, `--gl-focus-ring` |
| `--selected-bg`, `--selected-text` | `--gl-accent-soft`, `--gl-accent` |
| `--drop-target-bg`, `--drop-target-border` | `--gl-accent-soft`, `--gl-accent-border` |
| `--pin-color`, `--modified-color` | `--gl-warning` |
| `--badge-bg`, `--badge-text` | `--gl-bg-emphasis`, `--gl-text-muted` |
| `--delete-color`, `--confirm-color` | `--gl-danger`, `--gl-success` (their hovers: `--gl-danger-soft`, `--gl-success-soft`) |
| `--error-color`, `--error-bg`, `--error-border` | `--gl-danger`, `--gl-danger-soft`, `--gl-danger-border` |
| `--scrollbar-thumb`, `--scrollbar-thumb-hover` | `--gl-border-strong`, `--gl-text-subtle` |

`--sidebar-font` (the font family) isn't a colour and stays.

---

## Theming (dark mode)

All three components read svelte-gridlite-kit's `--gl-*` custom properties, so one map themes the grid and the views alike (since 0.3.0). Each has today's light colour as its fallback: an app that sets nothing sees the 0.2 look. The package ships no palette and doesn't read `prefers-color-scheme`.

**Map the tokens** to your design system on any ancestor:

```css
:root {
  --gl-bg: var(--app-surface);
  --gl-bg-subtle: var(--app-surface-2);
  --gl-text: var(--app-ink);
  --gl-border: var(--app-line);
  --gl-accent: var(--app-brand);
  /* … */
}
```

**Or use the kit's dark palette:** with svelte-gridlite-kit's CSS loaded, `class="gridlite-dark"` (or `data-gridlite-theme="dark"`) on an ancestor of the components themes them too.

| Token | Used for |
|---|---|
| `--gl-bg`, `--gl-bg-subtle`, `--gl-bg-muted`, `--gl-bg-emphasis` | Panels, the dropdown and dialog; subtle areas; hover; badges |
| `--gl-text`, `--gl-text-secondary`, `--gl-text-muted`, `--gl-text-subtle` | Text, from strongest to faintest |
| `--gl-border`, `--gl-border-strong` | Dividers; inputs and buttons |
| `--gl-accent`, `--gl-accent-hover`, `--gl-accent-soft`, `--gl-accent-border`, `--gl-on-accent`, `--gl-focus-ring` | The Save button, focus, the active and highlighted view, drop targets |
| `--gl-danger`, `--gl-danger-soft`, `--gl-danger-border` | Delete, errors, the required mark |
| `--gl-success`, `--gl-success-soft` | Confirm, the dialog's ticks |
| `--gl-warning` | The pin and the modified marker |

The modal scrim and the drop shadows stay black with alpha, on both themes.

**No Tailwind needed:** since 0.3.0, `ViewSelector` and `SaveViewModal` style themselves with scoped CSS, like `ViewSidebar`. They no longer rely on the app's Tailwind build. Their class names (`vs-*`, `svm-*`) aren't part of the API.

---

## ViewConfig Type

What gets saved with each view:

```typescript
interface ViewConfig {
  filters: FilterNode[];          // conditions and nested groups (since 0.4.0)
  filterLogic: 'and' | 'or';
  sorting: SortConfig[];
  grouping: GroupConfig[];
  aggregateFilters?: AggregateFilter[]; // HAVING filters on grouped rows (since 0.4.0)
  columnVisibility: Record<string, boolean>;
  columnOrder: string[];
  columnWidths: Record<string, number>;
  pageSize?: number;
}
```

The filter, sort, group and aggregate types are svelte-gridlite-kit's own, re-exported by this package, so a config passes to and from the grid without mapping.
