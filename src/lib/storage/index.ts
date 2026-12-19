/**
 * `@shotleybuilder/svelte-gridlite-views/storage` (#14): the storages
 * without the Svelte components, so plain Node (scripts, servers, tests
 * without the Svelte plugin) can import them.
 *
 * Never import a component, or anything that does, from here:
 * `scripts/development/check-node-entry.mjs` (run by `pnpm package`)
 * loads this entry in plain Node and fails if it can't.
 */

export { pgliteViewStorage } from "./pglite.js";
export { localStorageViewStorage } from "./local.js";
export { moveViews } from "./move.js";
export { runViewMigrations } from "../db/migrations.js";

export type {
  ViewStorage,
  ViewUpdates,
  GroupRecord,
  ColumnStateEntry,
} from "./types.js";
export type { MoveResult } from "./move.js";
export type { SavedView, ViewConfig, ViewGroup } from "../types.js";
