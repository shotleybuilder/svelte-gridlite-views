/**
 * Raw SQL CRUD functions for _gridlite_view_groups
 *
 * These operate directly on PGLite. The store layer (view-store.ts) wraps
 * these with reactive Svelte store updates.
 */

import type { PGliteWithLive } from "@electric-sql/pglite/live";
import type { ViewGroup, ViewGroupInput } from "../types.js";
import type { GroupRecord } from "../storage/types.js";
import type { ViewGroupRow } from "./rows.js";
import { GROUP_LIMIT } from "./limits.js";
import { toIso, utcColumns } from "./timestamps.js";

/** SELECT for groups: every column, plus the timestamps as UTC ISO text. */
export const GROUP_SELECT = `SELECT *, ${utcColumns("created_at", "updated_at")} FROM _gridlite_view_groups`;

// ─── Row ↔ Domain mapping ─────────────────────────────────────────

export function rowToGroup(row: ViewGroupRow): ViewGroup {
  return {
    id: row.id,
    gridId: row.grid_id,
    name: row.name,
    icon: row.icon ?? undefined,
    sortOrder: row.sort_order,
    createdAt: toIso(row.created_at_utc, row.created_at),
    updatedAt: toIso(row.updated_at_utc, row.updated_at),
  };
}

// ─── CRUD ─────────────────────────────────────────────────────────

/**
 * Insert a group record as given (id, timestamps) with the next sort_order.
 * One statement: the count check, the next sort_order and the insert, so
 * concurrent calls can't pass the limit or share a sort_order. A duplicate
 * name fails on the UNIQUE (grid_id, name) constraint (code 23505).
 */
export async function insertGroup(
  db: PGliteWithLive,
  gridId: string,
  group: GroupRecord,
): Promise<ViewGroup> {
  const inserted = await db.query(
    `INSERT INTO _gridlite_view_groups (id, grid_id, name, icon, sort_order, created_at, updated_at)
		 SELECT $1, $2, $3, $4,
		        COALESCE((SELECT MAX(sort_order) FROM _gridlite_view_groups WHERE grid_id = $2), -1) + 1,
		        $5::timestamp, $7::timestamp
		 WHERE (SELECT COUNT(*) FROM _gridlite_view_groups WHERE grid_id = $2) < $6`,
    [
      group.id,
      gridId,
      group.name,
      group.icon ?? null,
      group.createdAt,
      GROUP_LIMIT,
      group.updatedAt,
    ],
  );
  if (!inserted.affectedRows) {
    throw new Error(`Group limit reached (${GROUP_LIMIT} groups per grid)`);
  }

  const result = await db.query<ViewGroupRow>(
    `${GROUP_SELECT} WHERE grid_id = $1 AND id = $2`,
    [gridId, group.id],
  );

  return rowToGroup(result.rows[0]);
}

/** Build a new group record from input (a new id, now) and insert it. */
export async function createGroup(
  db: PGliteWithLive,
  gridId: string,
  input: ViewGroupInput,
): Promise<ViewGroup> {
  const now = new Date().toISOString();
  return insertGroup(db, gridId, {
    id: crypto.randomUUID(),
    gridId,
    name: input.name,
    icon: input.icon,
    createdAt: now,
    updatedAt: now,
  });
}

export async function renameGroup(
  db: PGliteWithLive,
  gridId: string,
  id: string,
  newName: string,
): Promise<void> {
  const result = await db.query(
    `UPDATE _gridlite_view_groups SET name = $1, updated_at = CURRENT_TIMESTAMP WHERE grid_id = $2 AND id = $3`,
    [newName, gridId, id],
  );
  if (!result.affectedRows) throw new Error("Group not found in this grid");
}

export async function updateGroupIcon(
  db: PGliteWithLive,
  gridId: string,
  id: string,
  icon: string | null,
): Promise<void> {
  const result = await db.query(
    `UPDATE _gridlite_view_groups SET icon = $1, updated_at = CURRENT_TIMESTAMP WHERE grid_id = $2 AND id = $3`,
    [icon, gridId, id],
  );
  if (!result.affectedRows) throw new Error("Group not found in this grid");
}

export async function deleteGroup(
  db: PGliteWithLive,
  gridId: string,
  id: string,
): Promise<void> {
  // FK ON DELETE SET NULL handles ungrouping views automatically
  await db.query(
    `DELETE FROM _gridlite_view_groups WHERE grid_id = $1 AND id = $2`,
    [gridId, id],
  );
}

export async function reorderGroups(
  db: PGliteWithLive,
  gridId: string,
  orderedIds: string[],
): Promise<void> {
  // One statement, so two concurrent reorders can't interleave into a mix.
  await db.query(
    `UPDATE _gridlite_view_groups AS g
		 SET sort_order = o.ord - 1, updated_at = CURRENT_TIMESTAMP
		 FROM unnest($2::text[]) WITH ORDINALITY AS o(id, ord)
		 WHERE g.grid_id = $1 AND g.id = o.id`,
    [gridId, orderedIds],
  );
}

/**
 * Move a view into a group, or out of any group with `groupId` null.
 * Both must belong to `gridId`; otherwise nothing changes and it throws.
 */
export async function moveViewToGroup(
  db: PGliteWithLive,
  gridId: string,
  viewId: string,
  groupId: string | null,
): Promise<void> {
  const result = await db.query(
    `UPDATE _gridlite_views SET group_id = $1, updated_at = CURRENT_TIMESTAMP
		 WHERE grid_id = $2 AND id = $3
		   AND ($1::text IS NULL OR EXISTS (
		     SELECT 1 FROM _gridlite_view_groups WHERE grid_id = $2 AND id = $1
		   ))`,
    [groupId, gridId, viewId],
  );
  if (!result.affectedRows) {
    throw new Error("View or group not found in this grid");
  }
}

export async function groupNameExists(
  db: PGliteWithLive,
  gridId: string,
  name: string,
  excludeId?: string,
): Promise<boolean> {
  const result = excludeId
    ? await db.query(
        `SELECT 1 FROM _gridlite_view_groups WHERE grid_id = $1 AND name = $2 AND id != $3 LIMIT 1`,
        [gridId, name, excludeId],
      )
    : await db.query(
        `SELECT 1 FROM _gridlite_view_groups WHERE grid_id = $1 AND name = $2 LIMIT 1`,
        [gridId, name],
      );

  return result.rows.length > 0;
}

export async function getGroupCount(
  db: PGliteWithLive,
  gridId: string,
): Promise<number> {
  const result = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text as count FROM _gridlite_view_groups WHERE grid_id = $1`,
    [gridId],
  );
  return parseInt(result.rows[0].count, 10);
}
