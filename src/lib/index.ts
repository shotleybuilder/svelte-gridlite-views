/**
 * @package @shotleybuilder/svelte-gridlite-views
 * @description Save and restore table view configurations, over PGLite, localStorage or your own storage
 * @author Jason (Shotley Builder)
 * @license MIT
 */

// Components
export { default as SaveViewModal } from "./components/SaveViewModal.svelte";
export { default as ViewSelector } from "./components/ViewSelector.svelte";
export { default as ViewSidebar } from "./components/ViewSidebar.svelte";

// Store Factory
export { initViewStore } from "./stores/view-store.js";

// Storage
export { pgliteViewStorage } from "./storage/pglite.js";
export { localStorageViewStorage } from "./storage/local.js";
export { moveViews } from "./storage/move.js";
export type { MoveResult } from "./storage/move.js";
export type {
  ViewStorage,
  ViewUpdates,
  GroupRecord,
  ColumnStateEntry,
} from "./storage/types.js";

// PGLite migrations (pgliteViewStorage's init runs them too)
export { runViewMigrations } from "./db/migrations.js";

// Types
export type {
  SavedView,
  SavedViewInput,
  ViewConfig,
  ViewStoreBundle,
  ViewActions,
  // svelte-gridlite-kit's own types, re-exported (#13)
  FilterNode,
  FilterCondition,
  FilterGroup,
  FilterOperator,
  FilterLogic,
  SortConfig,
  GroupConfig,
  AggregationConfig,
  AggregateFunction,
  AggregateFilter,
  AggregateFilterOperator,
  ViewGroup,
  ViewGroupInput,
  GroupActions,
} from "./types.js";
