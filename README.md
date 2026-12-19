# svelte-gridlite-views

Save and restore table view configurations (filters, sorting, columns) for Svelte 5 apps using [svelte-gridlite-kit](https://github.com/shotleybuilder/svelte-gridlite-kit). Views and their groups are grid-scoped and kept by a `ViewStorage`: PGLite (shared with the grid, with live queries), localStorage, or your own (for example your server).

## Status

**v0.2 — Beta.** Published to npm as `@shotleybuilder/svelte-gridlite-views`.

## Installation

```bash
pnpm add @shotleybuilder/svelte-gridlite-views @shotleybuilder/svelte-gridlite-kit
pnpm add @electric-sql/pglite   # only for pgliteViewStorage
```

Peer dependencies: Svelte 5; svelte-gridlite-kit `^0.14.0 || ^1.0.0-rc.1` (since 0.4.0: views use the kit's filter, sort, group and column-state types, imported as types only); and PGLite `>=0.5.0 <0.7.0` (optional since 0.3.0: needed only for `pgliteViewStorage`).

## Quick Start

```svelte
<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import {
    initViewStore,
    localStorageViewStorage,
    ViewSelector,
    SaveViewModal
  } from '@shotleybuilder/svelte-gridlite-views';
  import type { ViewStoreBundle, ViewConfig } from '@shotleybuilder/svelte-gridlite-views';

  let viewStore: ViewStoreBundle | null = null;
  let ready = false;
  let showSaveModal = false;
  let capturedConfig: ViewConfig | null = null;

  onMount(async () => {
    viewStore = initViewStore(localStorageViewStorage(), 'my-grid-id');
    await viewStore.actions.waitForReady();
    ready = true;
  });

  onDestroy(() => viewStore?.destroy());
</script>

{#if ready && viewStore}
  <ViewSelector {viewStore} on:viewSelected={(e) => applyConfig(e.detail.view.config)} />
  <button on:click={() => { capturedConfig = captureConfig(); showSaveModal = true; }}>Save View</button>

  {#if showSaveModal && capturedConfig}
    <SaveViewModal {viewStore} bind:open={showSaveModal} config={capturedConfig} />
  {/if}
{/if}
```

To keep views in PGLite (shared with a svelte-gridlite-kit grid on PGLite), pass `pgliteViewStorage(db)` instead:

```ts
import { PGlite } from '@electric-sql/pglite';
import { live } from '@electric-sql/pglite/live';
import { initViewStore, pgliteViewStorage } from '@shotleybuilder/svelte-gridlite-views';

const db = await PGlite.create({ extensions: { live } });
viewStore = initViewStore(pgliteViewStorage(db), 'my-grid-id');
```

> **SvelteKit note:** the store needs the browser (`initViewStore` throws on the server), and PGLite requires browser APIs (WebAssembly, IndexedDB). Disable SSR for pages that use it:
>
> ```typescript
> // +layout.ts or +page.ts
> export const ssr = false;
> ```
>
> With PGLite, also add to your `vite.config.ts`:
>
> ```typescript
> optimizeDeps: {
>   exclude: ['@electric-sql/pglite']
> }
> ```

## Guides

Structured reference docs for every feature, designed to be both human-readable and AI-agent-friendly:

- **[Quick Start](.claude/skills/quick-start/SKILL.md)** — Install, choosing a storage, initViewStore, ViewSelector + SaveViewModal
- **[Store API](.claude/skills/store-api/SKILL.md)** — Complete ViewStoreBundle reference: stores, actions, types; the `ViewStorage` interface
- **[Components](.claude/skills/components/SKILL.md)** — ViewSelector, ViewSidebar and SaveViewModal props, events, patterns
- **[View CRUD](.claude/skills/view-crud/SKILL.md)** — Save, load, update, delete, rename, default views
- **[Recipes](.claude/skills/recipes/SKILL.md)** — Integration with svelte-gridlite-kit, multiple grids, leaving PGLite with `moveViews`, your own storage

## For AI Agents

This library includes structured skill files in `.claude/skills/` optimised for Claude Code and other AI coding assistants. Each skill file covers one topic with:

- Quick copy-paste examples
- Complete prop/type references
- Common patterns and troubleshooting

**To use in a consuming project:** Copy the relevant `.claude/skills/<topic>/SKILL.md` files into your project, or point your AI agent at this repository's `.claude/skills/` directory. See `CLAUDE.md` for additional architectural context and integration guidance.

## API Reference

### Components

| Component | Props | Events |
|---|---|---|
| `ViewSelector` | `viewStore: ViewStoreBundle` | `viewSelected`, `deleteView` |
| `ViewSidebar` | `viewStore`, `groups` (fallback), `storageKey` (defaults per grid), `isDocked`, `width`, `showSearch`, `showPinned`, `searchPlaceholder` | `viewSelected`, `deleteView`, `pin`, `groupToggle`, `groupCreated`, `groupDeleted`, `groupRenamed`, `viewMoved` |
| `SaveViewModal` | `viewStore`, `open`, `config`, `originalQuery?` | `save` |

`ViewSelector` (dropdown) and `ViewSidebar` (persistent panel) are interchangeable — same `viewStore` prop, same `viewSelected` event. The sidebar also supports persisted group management with drag-and-drop.

### Theming

The three components read svelte-gridlite-kit's `--gl-*` custom properties (`--gl-bg`, `--gl-text`, `--gl-border`, `--gl-accent`…), with today's light colours as fallbacks. One map on `:root` themes the grid and the views alike, and the kit's `.gridlite-dark` class works too. They style themselves with scoped CSS and don't need your Tailwind. The token list, and how 0.2's sidebar variables (removed in 0.4.0) map to the tokens, are in the [Components guide](.claude/skills/components/SKILL.md#theming-dark-mode).

### Store Factory

```typescript
initViewStore(storage: ViewStorage, gridId: string): ViewStoreBundle
```

`initViewStore(db, gridId)` with a PGLite instance was removed in 0.4.0 and now throws: pass `pgliteViewStorage(db)`.

Returns grid-scoped reactive stores + CRUD actions. See [Store API guide](.claude/skills/store-api/SKILL.md).

### Validation

The store and its storage enforce these, whichever component or code calls it:

- 50 views and 20 groups per grid, checked atomically by the storage, so concurrent saves can't pass them;
- names of 1–100 characters, stored trimmed, and descriptions of up to 500 (the store);
- unique view and group names per grid (the storage).

A broken rule rejects the action with a message such as `View limit reached (50 views per grid)` or `A view named "x" already exists`. The full table is in the [Store API guide](.claude/skills/store-api/SKILL.md#validation-rules). If initialization fails, `waitForReady()` rejects, and the `error` store holds the error.

### Storage

```typescript
pgliteViewStorage(db: PGliteWithLive): ViewStorage   // the _gridlite_* tables; init runs the migrations
localStorageViewStorage(prefix = 'gridlite-views'): ViewStorage  // one JSON document per grid
moveViews(from: ViewStorage, to: ViewStorage, gridIds: string[]): Promise<MoveResult>
runViewMigrations(db)                                // idempotent PGLite schema setup
```

A `ViewStorage` keeps views, groups and column state, keyed by grid id. Its column-state calls are those of svelte-gridlite-kit's `QueryAdapter`. Implement it to keep views elsewhere, such as on your server; it must enforce the limits and unique names. `moveViews` copies a grid's views from one storage to another, for apps leaving PGLite. See the [Store API guide](.claude/skills/store-api/SKILL.md#viewstorage) and the [Recipes](.claude/skills/recipes/SKILL.md).

**Outside Svelte** (since 0.4.1): the root entry also exports the components, so plain Node (scripts, servers, tests without the Svelte plugin) can't load it. Import the storages from `/storage` instead. It exports the four functions above and the storage types, and no components:

```typescript
import { pgliteViewStorage, localStorageViewStorage, moveViews } from '@shotleybuilder/svelte-gridlite-views/storage';
```

The raw db functions (`saveView(db, …)`, `loadViews(db, …)`, the group functions) and the row types `ViewRow` and `ViewGroupRow` were removed in 0.3.0.

### Types

```typescript
SavedView, SavedViewInput, ViewConfig, ViewStoreBundle, ViewActions,
// svelte-gridlite-kit's own types, re-exported:
FilterNode, FilterCondition, FilterGroup, FilterOperator, FilterLogic,
SortConfig, GroupConfig, AggregationConfig, AggregateFunction,
AggregateFilter, AggregateFilterOperator,
ViewGroup, ViewGroupInput, GroupActions,
ViewStorage, ViewUpdates, GroupRecord, ColumnStateEntry, MoveResult
```

## Architecture

```
UI Components (Svelte)
    ↕ (events/props)
Svelte Stores (a cache per grid, refreshed after writes and on watch)
    ↕ (ViewStorage)
pgliteViewStorage ── PGLite tables (_gridlite_views, _gridlite_view_groups), live queries
localStorageViewStorage ── one JSON document per grid
your own storage ── for example your server
```

### Key Design Decisions

- **A storage interface.** The store runs over a `ViewStorage`, so views don't need PGLite (since 0.3.0).
- **Consumer provides the PGLite instance** when views live in PGLite. Avoids multiple databases; shares the instance with svelte-gridlite-kit.
- **Grid-scoped views.** Each view belongs to a `grid_id`, enabling multiple independent grids.
- **Prop-based stores.** `initViewStore()` returns a `ViewStoreBundle` per grid, not global stores. Components receive it as a prop.
- **The store keeps itself current.** After each write the store refreshes from its storage, and a storage's `watch` (PGLite live queries, the `storage` event) brings in changes made elsewhere.
- **JSONB for complex config** in PGLite: filters, sorting, grouping and column state as JSONB.

### Relationship to svelte-gridlite-kit

With PGLite, both libraries share a single instance. svelte-gridlite-kit provides the data grid; svelte-gridlite-views provides view persistence. A grid on another adapter (such as the HTTP adapter) keeps its views in another `ViewStorage`. Neither depends on the other at the package level, but they're designed to work together.

## Origin

Fork from [`svelte-table-views-tanstack`](https://github.com/shotleybuilder/svelte-table-views-tanstack) (v0.1.7), replacing TanStack DB with PGLite as the persistence layer. svelte-table-views-tanstack remains valuable for apps using TanStack DB/TanStack Table.

See [Architecture Plan](docs/architecture-plan.md) for the full rationale.

## Development

```bash
pnpm install         # Install dependencies
pnpm dev             # Start dev server (demo app)
pnpm build           # Build the demo and the package
pnpm package         # Package for npm (svelte-package + publint)
pnpm check           # Type checking
pnpm test:run        # Run tests
```

## License

MIT
