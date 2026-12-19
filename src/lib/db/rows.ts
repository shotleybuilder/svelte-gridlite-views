/**
 * Database rows (internal from 0.3.0): the snake_case shapes PGLite returns
 * for _gridlite_views and _gridlite_view_groups.
 */

import type {
  AggregateFilter,
  FilterNode,
  GroupConfig,
  SortConfig,
} from "../types.js";

export interface ViewRow {
  id: string;
  grid_id: string;
  group_id: string | null;
  name: string;
  description: string | null;
  // JSONB columns: PGLite returns them parsed
  filters: FilterNode[];
  filter_logic: string;
  sorting: SortConfig[];
  grouping: GroupConfig[];
  aggregate_filters: AggregateFilter[] | null;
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
