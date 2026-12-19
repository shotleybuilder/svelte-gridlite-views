/**
 * The storage interface the view store runs over (#6).
 *
 * A storage keeps saved views, view groups and column state,
 * keyed by grid id. The package ships two: `pgliteViewStorage(db)` and
 * `localStorageViewStorage(prefix)`. An app can pass its own, for example
 * to keep views on its server; it must enforce the rules below.
 */

import type { ColumnStateEntry } from "@shotleybuilder/svelte-gridlite-kit/adapter";
import type { SavedView, ViewGroup } from "../types.js";

/** One column's persisted state: svelte-gridlite-kit's own type. */
export type { ColumnStateEntry };

/** The fields of a view `updateView` can change. */
export type ViewUpdates = Partial<
  Pick<SavedView, "name" | "description" | "config" | "originalQuery">
>;

/** A group as `insertGroup` takes it: the storage assigns `sortOrder`. */
export type GroupRecord = Omit<ViewGroup, "sortOrder" | "isCollapsed">;

/**
 * Persistence for saved views, view groups and column state.
 *
 * Every method is keyed by grid id; nothing reaches another grid. The
 * caller makes ids and timestamps. A storage enforces, atomically and with
 * these messages:
 * - `insertView`: `View limit reached (50 views per grid)`,
 *   `A view named "<name>" already exists`, `Group not found in this grid`;
 * - `updateView`: `A view named "<name>" already exists` (resending the
 *   view's own name passes), `View not found in this grid`;
 * - `setDefaultView`: `View not found in this grid`;
 * - `insertGroup`: `Group limit reached (20 groups per grid)`,
 *   `A group named "<name>" already exists`;
 * - `renameGroup`: the duplicate name, `Group not found in this grid`;
 * - `updateGroupIcon`: `Group not found in this grid`;
 * - `moveViewToGroup`: `View or group not found in this grid`.
 *
 * `touchView`, `deleteView` and `deleteGroup` on an unknown id do nothing;
 * `reorderGroups` ignores ids not in the grid.
 */
export interface ViewStorage {
  /** Prepare the storage (migrations etc.). The store awaits it once. */
  init?(): Promise<void>;
  /**
   * Call `onChange` when the grid's views or groups change outside this
   * store (another tab, another writer). Resolves to an unsubscribe.
   */
  watch?(gridId: string, onChange: () => void): Promise<() => void>;

  /** The grid's views, sorted by name. */
  loadViews(gridId: string): Promise<SavedView[]>;
  loadView(gridId: string, id: string): Promise<SavedView | null>;
  /**
   * Store a view as given (`id`, `groupId`, `usageCount`, timestamps),
   * except `isDefault`, which is stored false: use `setDefaultView`.
   */
  insertView(gridId: string, view: SavedView): Promise<SavedView>;
  /** Change the given fields and set `updatedAt` to now. */
  updateView(gridId: string, id: string, updates: ViewUpdates): Promise<void>;
  /** `usageCount + 1`; `lastUsed` and `updatedAt` to now. */
  touchView(gridId: string, id: string): Promise<void>;
  /** Delete the view and its column state; a deleted default leaves none. */
  deleteView(gridId: string, id: string): Promise<void>;
  /** Make the view the grid's only default. */
  setDefaultView(gridId: string, id: string): Promise<void>;
  loadDefaultView(gridId: string): Promise<SavedView | null>;

  /** The grid's groups, sorted by `sortOrder`. */
  loadGroups(gridId: string): Promise<ViewGroup[]>;
  /** Store a group as given, with the next `sortOrder`. */
  insertGroup(gridId: string, group: GroupRecord): Promise<ViewGroup>;
  renameGroup(gridId: string, id: string, name: string): Promise<void>;
  updateGroupIcon(
    gridId: string,
    id: string,
    icon: string | null,
  ): Promise<void>;
  /** Delete the group; its views become ungrouped. */
  deleteGroup(gridId: string, id: string): Promise<void>;
  /** Set each listed group's `sortOrder` to its index. */
  reorderGroups(gridId: string, orderedIds: string[]): Promise<void>;
  /** Move a view into a group, or out of any with `groupId` null. */
  moveViewToGroup(
    gridId: string,
    viewId: string,
    groupId: string | null,
  ): Promise<void>;

  /**
   * The grid's column state, or a view's; `[]` when none is saved. Sorted
   * by `position` (nulls last), then by name. The same call as
   * svelte-gridlite-kit's `QueryAdapter.loadColumnState`.
   */
  loadColumnState(gridId: string, viewId?: string): Promise<ColumnStateEntry[]>;
  /**
   * Replace the grid's column state, or a view's, with `columns`: one
   * entry per column name (a later entry for a name wins). A view's state
   * needs no saved view of that id, and goes when that view is deleted.
   */
  saveColumnState(
    gridId: string,
    columns: ColumnStateEntry[],
    viewId?: string,
  ): Promise<void>;
}
