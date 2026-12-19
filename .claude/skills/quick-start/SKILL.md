---
name: gridlite-views-quick-start
description: "Minimal setup for svelte-gridlite-views: install, choosing a storage (localStorage or PGLite), initViewStore, ViewSelector + SaveViewModal usage, SvelteKit config. Use when integrating saved views into a project."
user-invocable: true
---

# Gridlite Views Quick Start

## Install

```bash
pnpm add @shotleybuilder/svelte-gridlite-views @shotleybuilder/svelte-gridlite-kit
pnpm add @electric-sql/pglite   # only if views live in PGLite
```

## Choose a storage

| Storage | Use when |
|---|---|
| `localStorageViewStorage()` | The grid isn't on PGLite (for example svelte-gridlite-kit's HTTP adapter), or you just want views in the browser |
| `pgliteViewStorage(db)` | The grid already runs on PGLite: views share its database and its live queries |
| Your own `ViewStorage` | Views should live elsewhere, such as your server (see the Store API and Recipes skills) |

## SvelteKit Config

Disable SSR for pages using the view store (it throws on the server; PGLite also needs browser APIs):

```typescript
// src/routes/+layout.ts (or +page.ts)
export const ssr = false;
```

With PGLite, add to `vite.config.ts`:

```typescript
export default defineConfig({
  optimizeDeps: {
    exclude: ['@electric-sql/pglite']
  }
});
```

## Minimal Integration

```svelte
<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import {
    initViewStore,
    localStorageViewStorage,
    ViewSelector,
    SaveViewModal
  } from '@shotleybuilder/svelte-gridlite-views';
  import type { ViewStoreBundle, ViewConfig, SavedView } from '@shotleybuilder/svelte-gridlite-views';

  let viewStore: ViewStoreBundle | null = null;
  let ready = false;
  let showSaveModal = false;
  let capturedConfig: ViewConfig | null = null;

  onMount(async () => {
    // 1–2. Initialize the view store for this grid, over a storage
    viewStore = initViewStore(localStorageViewStorage(), 'my-grid-id');
    await viewStore.actions.waitForReady();
    ready = true;
  });

  onDestroy(() => {
    viewStore?.destroy();
  });

  // 3. Capture current table state as a ViewConfig
  function captureCurrentConfig(): ViewConfig {
    return {
      filters: [],
      filterLogic: 'and',
      sorting: [],
      grouping: [],
      columnVisibility: {},
      columnOrder: ['name', 'email', 'status'],
      columnWidths: {},
      pageSize: 25
    };
  }

  function handleSaveView() {
    capturedConfig = captureCurrentConfig();
    showSaveModal = true;
  }

  function handleViewSelected(event: CustomEvent<{ view: SavedView }>) {
    const view = event.detail.view;
    // Apply view.config to your table state
    console.log('Loaded view:', view.name, view.config);
  }
</script>

{#if ready && viewStore}
  <ViewSelector {viewStore} on:viewSelected={handleViewSelected} />
  <button on:click={handleSaveView}>Save View</button>

  {#if showSaveModal && capturedConfig}
    <SaveViewModal
      {viewStore}
      bind:open={showSaveModal}
      config={capturedConfig}
      on:save={(e) => console.log('Saved:', e.detail.name)}
    />
  {/if}
{/if}
```

## With svelte-gridlite-kit (Shared PGLite)

```svelte
<script lang="ts">
  // The PGLite instance from svelte-gridlite-kit is reused —
  // no second database, no second persistence layer.
  import { GridLite } from '@shotleybuilder/svelte-gridlite-kit';
  import {
    initViewStore,
    pgliteViewStorage,
    ViewSelector
  } from '@shotleybuilder/svelte-gridlite-views';

  // Both libraries share the same db instance (created with the live extension)
  viewStore = initViewStore(pgliteViewStorage(db), 'my-grid-id');
</script>
```

## Common Mistakes

1. **Forgetting `ssr = false`** — the store needs the browser; PGLite needs WASM and IndexedDB
2. **Missing `optimizeDeps.exclude`** (PGLite) — Vite tries to pre-bundle PGLite and fails
3. **Not waiting for `waitForReady()`** — views aren't loaded until the storage's init (for PGLite, the migrations) and the first load are done
4. **Forgetting the `live` extension** (PGLite) — `pgliteViewStorage` requires `PGliteWithLive`
5. **Not calling `destroy()`** — the storage's watch (live queries, the storage listener) leaks if not cleaned up
6. **Passing `db` straight to `initViewStore`** — removed in 0.4.0 (it throws); pass `pgliteViewStorage(db)`
