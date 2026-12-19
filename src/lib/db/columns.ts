/**
 * SQL for _gridlite_column_state (internal): svelte-gridlite-kit's table,
 * read and written the way its PGLite adapter does, so both see one state.
 * The grid's own state is the rows with view_id '__default__'.
 */

import type { PGliteWithLive } from "@electric-sql/pglite/live";
import type { ColumnStateEntry } from "../storage/types.js";

/** svelte-gridlite-kit's view_id for the grid's own state. */
export const GRID_STATE = "__default__";

interface ColumnStateRow {
  column_name: string;
  visible: boolean | null;
  width: number | null;
  position: number | null;
  label: string | null;
}

export async function loadColumnState(
  db: PGliteWithLive,
  gridId: string,
  viewId: string = GRID_STATE,
): Promise<ColumnStateEntry[]> {
  const result = await db.query<ColumnStateRow>(
    `SELECT column_name, visible, width, position, label
		 FROM _gridlite_column_state
		 WHERE grid_id = $1 AND view_id = $2
		 ORDER BY position NULLS LAST, column_name`,
    [gridId, viewId],
  );
  return result.rows.map((row) => ({
    name: row.column_name,
    visible: row.visible ?? true,
    width: row.width,
    position: row.position,
    label: row.label,
  }));
}

/**
 * Replace the grid's (or a view's) state in one transaction, so concurrent
 * saves can't interleave; the last save wins. PGLite doesn't sync a
 * transaction to its storage (IndexedDB) until a later query, so sync here.
 */
export async function saveColumnState(
  db: PGliteWithLive,
  gridId: string,
  columns: ColumnStateEntry[],
  viewId: string = GRID_STATE,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(
      `DELETE FROM _gridlite_column_state WHERE grid_id = $1 AND view_id = $2`,
      [gridId, viewId],
    );
    for (const col of columns) {
      await tx.query(
        `INSERT INTO _gridlite_column_state
				   (grid_id, view_id, column_name, visible, width, position, label)
				 VALUES ($1, $2, $3, $4, $5, $6, $7)
				 ON CONFLICT (grid_id, view_id, column_name) DO UPDATE SET
				   visible = EXCLUDED.visible, width = EXCLUDED.width,
				   position = EXCLUDED.position, label = EXCLUDED.label`,
        [
          gridId,
          viewId,
          col.name,
          col.visible ?? true,
          col.width ?? null,
          col.position ?? null,
          col.label ?? null,
        ],
      );
    }
  });
  await db.syncToFs();
}
