/**
 * Saved View Types for PGLite-backed Table Configuration Persistence
 *
 * Enables users to save table configurations (filters, sort, columns, etc.)
 * as named "views" scoped to a specific grid, stored in PGLite.
 */

import type { PGliteWithLive } from "@electric-sql/pglite/live";
import type { Readable, Writable } from "svelte/store";

// ─── Filter & Sort ────────────────────────────────────────────────

export interface FilterCondition {
  id: string;
  field: string;
  operator: string;
  value: unknown;
}

export type FilterLogic = "and" | "or";

export interface SortConfig {
  column: string;
  direction: "asc" | "desc";
}

export interface GroupConfig {
  column: string;
  aggregations?: AggregationConfig[];
}

export interface AggregationConfig {
  column: string;
  function: "sum" | "avg" | "count" | "min" | "max";
}

// ─── View Config ──────────────────────────────────────────────────

export interface ViewConfig {
  filters: FilterCondition[];
  filterLogic: FilterLogic;
  sorting: SortConfig[];
  grouping: GroupConfig[];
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

// ─── Database Row (snake_case from PGLite) ────────────────────────

export interface ViewRow {
  id: string;
  grid_id: string;
  group_id: string | null;
  name: string;
  description: string | null;
  // JSONB columns: PGLite returns them parsed
  filters: FilterCondition[];
  filter_logic: string;
  sorting: SortConfig[];
  grouping: GroupConfig[];
  column_visibility: Record<string, boolean>;
  column_order: string[];
  column_widths: Record<string, number>;
  page_size: number | null;
  original_query: string | null;
  is_default: boolean;
  usage_count: number;
  // TIMESTAMP columns: PGLite parses them as local time (see *_utc)
  last_used: Date;
  created_at: Date;
  updated_at: Date;
  // The same timestamps as UTC ISO text, when the query selects them
  last_used_utc?: string;
  created_at_utc?: string;
  updated_at_utc?: string;
}

// ─── View Group ───────────────────────────────────────────────────

export interface ViewGroupRow {
  id: string;
  grid_id: string;
  name: string;
  icon: string | null;
  sort_order: number;
  // TIMESTAMP columns: PGLite parses them as local time (see *_utc)
  created_at: Date;
  updated_at: Date;
  // The same timestamps as UTC ISO text, when the query selects them
  created_at_utc?: string;
  updated_at_utc?: string;
}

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
