/**
 * Saved View Types
 *
 * Enables users to save table configurations (filters, sort, columns, etc.)
 * as named "views" scoped to a specific grid, kept by a ViewStorage
 * (PGLite, localStorage or the app's own; see storage/types.ts).
 */

import type { Readable, Writable } from "svelte/store";

// ─── Filter, Sort, Group (svelte-gridlite-kit's own types) ───────

import type {
  AggregateFilter,
  FilterLogic,
  FilterNode,
  GroupConfig,
  SortConfig,
} from "@shotleybuilder/svelte-gridlite-kit/types";

export type {
  AggregateFilter,
  AggregateFilterOperator,
  AggregateFunction,
  AggregationConfig,
  FilterCondition,
  FilterGroup,
  FilterLogic,
  FilterNode,
  FilterOperator,
  GroupConfig,
  SortConfig,
} from "@shotleybuilder/svelte-gridlite-kit/types";

// ─── View Config ──────────────────────────────────────────────────

/**
 * A view's grid state. The filter, sort, group and aggregate shapes are
 * svelte-gridlite-kit's, so a config passes to and from the grid as is.
 */
export interface ViewConfig {
  /** Conditions and nested groups, as the grid's filter builder makes them. */
  filters: FilterNode[];
  filterLogic: FilterLogic;
  sorting: SortConfig[];
  grouping: GroupConfig[];
  /** HAVING filters on grouped rows; absent means none. */
  aggregateFilters?: AggregateFilter[];
  columnVisibility: Record<string, boolean>;
  columnOrder: string[];
  columnWidths: Record<string, number>;
  pageSize?: number;
}

// ─── Saved View ───────────────────────────────────────────────────

export interface SavedView {
  id: string;
  gridId: string;
  groupId?: string; // null/undefined = ungrouped
  name: string;
  description?: string;
  config: ViewConfig;
  originalQuery?: string;
  isDefault: boolean;
  usageCount: number;
  lastUsed: string; // ISO timestamp
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

export type SavedViewInput = Pick<SavedView, "name" | "config"> &
  Partial<Pick<SavedView, "description" | "originalQuery">>;

// ─── View Group ───────────────────────────────────────────────────

export interface ViewGroup {
  id: string;
  gridId: string;
  name: string;
  icon?: string;
  isCollapsed?: boolean; // Not set by the store; ViewSidebar keeps collapsed state in localStorage
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type ViewGroupInput = Pick<ViewGroup, "name"> &
  Partial<Pick<ViewGroup, "icon">>;

export interface GroupActions {
  createGroup(input: ViewGroupInput): Promise<ViewGroup>;
  renameGroup(id: string, newName: string): Promise<void>;
  updateGroupIcon(id: string, icon: string | null): Promise<void>;
  deleteGroup(id: string): Promise<void>;
  reorderGroups(orderedIds: string[]): Promise<void>;
  moveViewToGroup(viewId: string, groupId: string | null): Promise<void>;
  groupNameExists(name: string, excludeId?: string): Promise<boolean>;
}

// ─── View Store Bundle ────────────────────────────────────────────

export interface ViewActions {
  save(input: SavedViewInput): Promise<SavedView>;
  load(id: string): Promise<SavedView | undefined>;
  update(
    id: string,
    updates: Partial<
      Pick<SavedView, "name" | "description" | "config" | "originalQuery">
    >,
  ): Promise<void>;
  delete(id: string): Promise<void>;
  rename(id: string, newName: string): Promise<void>;
  markModified(): void;
  clearActive(): void;
  nameExists(name: string, excludeId?: string): Promise<boolean>;
  getStorageStats(): Promise<{
    count: number;
    limit: number;
    percentFull: number;
  }>;
  setDefaultView(id: string): Promise<void>;
  loadDefaultView(): Promise<SavedView | undefined>;
  /**
   * Resolves once migrations have run and the live queries have started.
   * Rejects with the error if initialization failed; `ready` then stays false.
   */
  waitForReady(): Promise<void>;
}

export interface ViewStoreBundle {
  /** The grid these views belong to, as passed to initViewStore. */
  gridId: string;
  savedViews: Readable<SavedView[]>;
  recentViews: Readable<SavedView[]>;
  savedGroups: Readable<ViewGroup[]>;
  activeViewId: Writable<string | null>;
  activeViewModified: Writable<boolean>;
  activeView: Readable<SavedView | null>;
  ready: Readable<boolean>;
  /** The initialization error, if init failed; null otherwise. */
  error: Readable<Error | null>;
  actions: ViewActions;
  groupActions: GroupActions;
  destroy: () => Promise<void>;
}
