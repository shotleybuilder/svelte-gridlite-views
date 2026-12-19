/**
 * The PGLite storage: the tables _gridlite_views and _gridlite_view_groups,
 * and svelte-gridlite-kit's _gridlite_column_state (#13), behind the
 * ViewStorage interface (#6).
 */

import type { PGliteWithLive } from "@electric-sql/pglite/live";
import type { ViewStorage } from "./types.js";
import type { ViewGroupRow } from "../db/rows.js";
import * as viewDb from "../db/views.js";
import * as groupDb from "../db/groups.js";
import * as columnDb from "../db/columns.js";
import { VIEW_SELECT } from "../db/views.js";
import { rowToGroup, GROUP_SELECT } from "../db/groups.js";
import { runViewMigrations } from "../db/migrations.js";

/** Map the groups table's UNIQUE (grid_id, name) violation to a clear error. */
function groupNameTaken(err: unknown, name: string): unknown {
  return (err as { code?: string } | null)?.code === "23505"
    ? new Error(`A group named "${name}" already exists`)
    : err;
}

/**
 * A ViewStorage over a PGLite instance with the live extension. `init`
 * runs the migrations; `watch` follows the tables with live queries, so
 * writes made elsewhere (for example by svelte-gridlite-kit) show too.
 */
export function pgliteViewStorage(db: PGliteWithLive): ViewStorage {
  return {
    async init() {
      await runViewMigrations(db);
    },

    async watch(gridId, onChange) {
      const unsubscribes: Array<() => Promise<void> | void> = [];
      const follow = async (sql: string) => {
        let first = true;
        const result = await db.live.query(sql, [gridId], () => {
          // The callback also delivers the initial results: skip those.
          if (first) {
            first = false;
            return;
          }
          onChange();
        });
        unsubscribes.push(result.unsubscribe);
      };
      try {
        await follow(`${VIEW_SELECT} WHERE grid_id = $1 ORDER BY name`);
        await follow(`${GROUP_SELECT} WHERE grid_id = $1 ORDER BY sort_order`);
      } catch (err) {
        await Promise.all(unsubscribes.map((u) => u()));
        throw err;
      }
      return () => {
        for (const u of unsubscribes) void u();
      };
    },

    loadViews: (gridId) => viewDb.loadViews(db, gridId),

    async loadView(gridId, id) {
      return (await viewDb.loadView(db, gridId, id)) ?? null;
    },

    insertView: (gridId, view) => viewDb.insertView(db, gridId, view),

    updateView: (gridId, id, updates) =>
      viewDb.updateView(db, gridId, id, updates),

    touchView: (gridId, id) => viewDb.touchViewUsage(db, gridId, id),

    deleteView: (gridId, id) => viewDb.deleteView(db, gridId, id),

    setDefaultView: (gridId, id) => viewDb.setDefaultView(db, gridId, id),

    async loadDefaultView(gridId) {
      return (await viewDb.loadDefaultView(db, gridId)) ?? null;
    },

    async loadGroups(gridId) {
      const result = await db.query<ViewGroupRow>(
        `${GROUP_SELECT} WHERE grid_id = $1 ORDER BY sort_order`,
        [gridId],
      );
      return result.rows.map(rowToGroup);
    },

    async insertGroup(gridId, group) {
      try {
        return await groupDb.insertGroup(db, gridId, group);
      } catch (err) {
        throw groupNameTaken(err, group.name);
      }
    },

    async renameGroup(gridId, id, name) {
      try {
        await groupDb.renameGroup(db, gridId, id, name);
      } catch (err) {
        throw groupNameTaken(err, name);
      }
    },

    updateGroupIcon: (gridId, id, icon) =>
      groupDb.updateGroupIcon(db, gridId, id, icon),

    deleteGroup: (gridId, id) => groupDb.deleteGroup(db, gridId, id),

    reorderGroups: (gridId, orderedIds) =>
      groupDb.reorderGroups(db, gridId, orderedIds),

    moveViewToGroup: (gridId, viewId, groupId) =>
      groupDb.moveViewToGroup(db, gridId, viewId, groupId),

    loadColumnState: (gridId, viewId) =>
      columnDb.loadColumnState(db, gridId, viewId),

    saveColumnState: (gridId, columns, viewId) =>
      columnDb.saveColumnState(db, gridId, columns, viewId),
  };
}
