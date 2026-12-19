/**
 * Raw SQL CRUD functions for _gridlite_views
 *
 * These operate directly on PGLite. The store layer (view-store.ts) wraps
 * these with reactive Svelte store updates.
 */

import type { PGliteWithLive } from "@electric-sql/pglite/live";
import type { SavedView, SavedViewInput, ViewConfig } from "../types.js";
import type { ViewRow } from "./rows.js";
import { VIEW_LIMIT } from "./limits.js";
import { toIso, utcColumns } from "./timestamps.js";

/** SELECT for views: every column, plus the timestamps as UTC ISO text. */
export const VIEW_SELECT = `SELECT *, ${utcColumns("last_used", "created_at", "updated_at")} FROM _gridlite_views`;

// ─── Row ↔ Domain mapping ─────────────────────────────────────────

export function rowToView(row: ViewRow): SavedView {
  return {
    id: row.id,
    gridId: row.grid_id,
    groupId: row.group_id ?? undefined,
    name: row.name,
    description: row.description ?? undefined,
    config: {
      filters:
        typeof row.filters === "string" ? JSON.parse(row.filters) : row.filters,
      filterLogic: (row.filter_logic as "and" | "or") ?? "and",
      sorting:
        typeof row.sorting === "string" ? JSON.parse(row.sorting) : row.sorting,
      grouping:
        typeof row.grouping === "string"
          ? JSON.parse(row.grouping)
          : row.grouping,
      ...aggregateFilters(row.aggregate_filters),
      columnVisibility:
        typeof row.column_visibility === "string"
          ? JSON.parse(row.column_visibility)
          : row.column_visibility,
      columnOrder:
        typeof row.column_order === "string"
          ? JSON.parse(row.column_order)
          : row.column_order,
      columnWidths:
        typeof row.column_widths === "string"
          ? JSON.parse(row.column_widths)
          : row.column_widths,
      pageSize: row.page_size ?? undefined,
    },
    originalQuery: row.original_query ?? undefined,
    isDefault: row.is_default ?? false,
    usageCount: row.usage_count ?? 0,
    lastUsed: toIso(row.last_used_utc, row.last_used),
    createdAt: toIso(row.created_at_utc, row.created_at),
    updatedAt: toIso(row.updated_at_utc, row.updated_at),
  };
}

/** The config's `aggregateFilters`, present only when there are some. */
function aggregateFilters(
  value: ViewRow["aggregate_filters"] | string | undefined,
): Pick<ViewConfig, "aggregateFilters"> {
  const list = typeof value === "string" ? JSON.parse(value) : value;
  return Array.isArray(list) && list.length > 0
    ? { aggregateFilters: list }
    : {};
}

// ─── CRUD ─────────────────────────────────────────────────────────

/**
 * Insert a view record as given (id, group, usage, timestamps); it is
 * stored as not the default. One statement checks the grid's view count,
 * name uniqueness and the group and inserts, so concurrent inserts can't
 * pass the limit or duplicate a name. Throws "View limit reached (50 views
 * per grid)", 'A view named "<name>" already exists' or "Group not found
 * in this grid". Lengths are the store's to check.
 */
export async function insertView(
  db: PGliteWithLive,
  gridId: string,
  view: SavedView,
): Promise<SavedView> {
  const inserted = await db.query(
    `INSERT INTO _gridlite_views
			(id, grid_id, group_id, name, description, filters, filter_logic, sorting,
			 grouping, column_visibility, column_order, column_widths, page_size,
			 original_query, is_default, usage_count, last_used, created_at, updated_at,
			 aggregate_filters)
		 SELECT $1, $2, $16, $3, $4, $5::jsonb, $6, $7::jsonb, $8::jsonb, $9::jsonb,
		        $10::jsonb, $11::jsonb, $12::int, $13, FALSE, $17::int,
		        $18::timestamp, $14::timestamp, $19::timestamp, $20::jsonb
		 WHERE (SELECT COUNT(*) FROM _gridlite_views WHERE grid_id = $2) < $15
		   AND NOT EXISTS (
		     SELECT 1 FROM _gridlite_views WHERE grid_id = $2 AND name = $3
		   )
		   AND ($16::text IS NULL OR EXISTS (
		     SELECT 1 FROM _gridlite_view_groups WHERE grid_id = $2 AND id = $16
		   ))`,
    [
      view.id,
      gridId,
      view.name,
      view.description ?? null,
      JSON.stringify(view.config.filters ?? []),
      view.config.filterLogic ?? "and",
      JSON.stringify(view.config.sorting ?? []),
      JSON.stringify(view.config.grouping ?? []),
      JSON.stringify(view.config.columnVisibility ?? {}),
      JSON.stringify(view.config.columnOrder ?? []),
      JSON.stringify(view.config.columnWidths ?? {}),
      view.config.pageSize ?? null,
      view.originalQuery ?? null,
      view.createdAt,
      VIEW_LIMIT,
      view.groupId ?? null,
      view.usageCount ?? 0,
      view.lastUsed,
      view.updatedAt,
      JSON.stringify(view.config.aggregateFilters ?? []),
    ],
  );

  if (!inserted.affectedRows) {
    const count = await getViewCount(db, gridId);
    if (count >= VIEW_LIMIT) {
      throw new Error(`View limit reached (${VIEW_LIMIT} views per grid)`);
    }
    if (await nameExists(db, gridId, view.name)) {
      throw new Error(`A view named "${view.name}" already exists`);
    }
    throw new Error("Group not found in this grid");
  }

  const result = await db.query<ViewRow>(
    `${VIEW_SELECT} WHERE grid_id = $1 AND id = $2`,
    [gridId, view.id],
  );

  return rowToView(result.rows[0]);
}

/** Build a new view record from input (a new id, now) and insert it. */
export async function saveView(
  db: PGliteWithLive,
  gridId: string,
  input: SavedViewInput,
): Promise<SavedView> {
  const now = new Date().toISOString();
  return insertView(db, gridId, {
    id: crypto.randomUUID(),
    gridId,
    name: input.name,
    description: input.description?.trim() || undefined,
    config: input.config,
    originalQuery: input.originalQuery,
    isDefault: false,
    usageCount: 0,
    lastUsed: now,
    createdAt: now,
    updatedAt: now,
  });
}

export async function loadView(
  db: PGliteWithLive,
  gridId: string,
  id: string,
): Promise<SavedView | undefined> {
  const result = await db.query<ViewRow>(
    `${VIEW_SELECT} WHERE grid_id = $1 AND id = $2`,
    [gridId, id],
  );

  if (result.rows.length === 0) return undefined;
  return rowToView(result.rows[0]);
}

export async function loadViews(
  db: PGliteWithLive,
  gridId: string,
): Promise<SavedView[]> {
  const result = await db.query<ViewRow>(
    `${VIEW_SELECT} WHERE grid_id = $1 ORDER BY name`,
    [gridId],
  );

  return result.rows.map(rowToView);
}

export async function updateView(
  db: PGliteWithLive,
  gridId: string,
  id: string,
  updates: Partial<
    Pick<SavedView, "name" | "description" | "config" | "originalQuery">
  >,
): Promise<void> {
  const setClauses: string[] = [];
  const params: unknown[] = [];
  let paramIndex = 1;

  if (updates.name !== undefined) {
    setClauses.push(`name = $${paramIndex++}`);
    params.push(updates.name);
  }
  if (updates.description !== undefined) {
    setClauses.push(`description = $${paramIndex++}`);
    params.push(updates.description?.trim() || null);
  }
  if (updates.originalQuery !== undefined) {
    setClauses.push(`original_query = $${paramIndex++}`);
    params.push(updates.originalQuery);
  }
  if (updates.config !== undefined) {
    setClauses.push(`filters = $${paramIndex++}`);
    params.push(JSON.stringify(updates.config.filters));
    setClauses.push(`filter_logic = $${paramIndex++}`);
    params.push(updates.config.filterLogic ?? "and");
    setClauses.push(`sorting = $${paramIndex++}`);
    params.push(JSON.stringify(updates.config.sorting ?? []));
    setClauses.push(`grouping = $${paramIndex++}`);
    params.push(JSON.stringify(updates.config.grouping ?? []));
    setClauses.push(`column_visibility = $${paramIndex++}`);
    params.push(JSON.stringify(updates.config.columnVisibility ?? {}));
    setClauses.push(`column_order = $${paramIndex++}`);
    params.push(JSON.stringify(updates.config.columnOrder ?? []));
    setClauses.push(`column_widths = $${paramIndex++}`);
    params.push(JSON.stringify(updates.config.columnWidths ?? {}));
    setClauses.push(`page_size = $${paramIndex++}`);
    params.push(updates.config.pageSize ?? null);
    setClauses.push(`aggregate_filters = $${paramIndex++}`);
    params.push(JSON.stringify(updates.config.aggregateFilters ?? []));
  }

  if (setClauses.length === 0) return;

  setClauses.push(`updated_at = CURRENT_TIMESTAMP`);
  const gridParam = paramIndex++;
  const idParam = paramIndex++;
  params.push(gridId, id);

  // A new name must not belong to another view in the grid; resending the
  // view's own name always passes (rows stored before 0.3 may share names).
  let nameCheck = "";
  if (updates.name !== undefined) {
    const nameParam = paramIndex++;
    params.push(updates.name);
    nameCheck = ` AND (name = $${nameParam} OR NOT EXISTS (
		  SELECT 1 FROM _gridlite_views other
		  WHERE other.grid_id = $${gridParam} AND other.id <> $${idParam}
		    AND other.name = $${nameParam}
		))`;
  }

  const result = await db.query(
    `UPDATE _gridlite_views SET ${setClauses.join(", ")}
		 WHERE grid_id = $${gridParam} AND id = $${idParam}${nameCheck}`,
    params,
  );

  if (!result.affectedRows) {
    const exists = await db.query(
      `SELECT 1 FROM _gridlite_views WHERE grid_id = $1 AND id = $2`,
      [gridId, id],
    );
    throw new Error(
      exists.rows.length === 0
        ? "View not found in this grid"
        : `A view named "${updates.name}" already exists`,
    );
  }
}

/** Delete a view and its column state, in one statement. */
export async function deleteView(
  db: PGliteWithLive,
  gridId: string,
  id: string,
): Promise<void> {
  await db.query(
    `WITH gone AS (
		   DELETE FROM _gridlite_views WHERE grid_id = $1 AND id = $2
		 )
		 DELETE FROM _gridlite_column_state WHERE grid_id = $1 AND view_id = $2`,
    [gridId, id],
  );
}

export async function touchViewUsage(
  db: PGliteWithLive,
  gridId: string,
  id: string,
): Promise<void> {
  await db.query(
    `UPDATE _gridlite_views
		 SET usage_count = usage_count + 1, last_used = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
		 WHERE grid_id = $1 AND id = $2`,
    [gridId, id],
  );
}

export async function setDefaultView(
  db: PGliteWithLive,
  gridId: string,
  viewId: string,
): Promise<void> {
  // One statement clears the old default and sets the new one, so
  // concurrent calls can't leave two defaults; nothing changes if the view
  // isn't in the grid.
  const result = await db.query(
    `UPDATE _gridlite_views
		 SET is_default = (id = $2),
		     updated_at = CASE WHEN id = $2 THEN CURRENT_TIMESTAMP ELSE updated_at END
		 WHERE grid_id = $1 AND (is_default OR id = $2)
		   AND EXISTS (SELECT 1 FROM _gridlite_views WHERE grid_id = $1 AND id = $2)`,
    [gridId, viewId],
  );
  if (!result.affectedRows) {
    throw new Error("View not found in this grid");
  }
}

export async function loadDefaultView(
  db: PGliteWithLive,
  gridId: string,
): Promise<SavedView | undefined> {
  const result = await db.query<ViewRow>(
    `${VIEW_SELECT} WHERE grid_id = $1 AND is_default = TRUE LIMIT 1`,
    [gridId],
  );

  if (result.rows.length === 0) return undefined;
  return rowToView(result.rows[0]);
}

export async function nameExists(
  db: PGliteWithLive,
  gridId: string,
  name: string,
  excludeId?: string,
): Promise<boolean> {
  const result = excludeId
    ? await db.query(
        `SELECT 1 FROM _gridlite_views WHERE grid_id = $1 AND name = $2 AND id != $3 LIMIT 1`,
        [gridId, name, excludeId],
      )
    : await db.query(
        `SELECT 1 FROM _gridlite_views WHERE grid_id = $1 AND name = $2 LIMIT 1`,
        [gridId, name],
      );

  return result.rows.length > 0;
}

export async function getViewCount(
  db: PGliteWithLive,
  gridId: string,
): Promise<number> {
  const result = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text as count FROM _gridlite_views WHERE grid_id = $1`,
    [gridId],
  );

  return parseInt(result.rows[0].count, 10);
}
