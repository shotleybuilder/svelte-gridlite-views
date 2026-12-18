/**
 * View Store Factory
 *
 * Creates a grid-scoped bundle of Svelte stores and CRUD actions
 * backed by PGLite live queries. Each grid gets its own independent
 * store instance via initViewStore().
 */

import { writable, derived, get } from "svelte/store";
import type { Readable, Writable } from "svelte/store";
import type { PGliteWithLive } from "@electric-sql/pglite/live";
import type {
  SavedView,
  SavedViewInput,
  ViewRow,
  ViewStoreBundle,
  ViewActions,
  ViewGroup,
  ViewGroupRow,
  ViewGroupInput,
  GroupActions,
} from "../types.js";
import { rowToView } from "../db/views.js";
import * as viewDb from "../db/views.js";
import { rowToGroup } from "../db/groups.js";
import * as groupDb from "../db/groups.js";
import { runViewMigrations } from "../db/migrations.js";
import { VIEW_LIMIT, NAME_MAX, DESCRIPTION_MAX } from "../db/limits.js";

// ─── Validation (the db layer enforces counts and name uniqueness) ──

function viewName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("View name is required");
  if (trimmed.length > NAME_MAX) {
    throw new Error(`View name must be ${NAME_MAX} characters or less`);
  }
  return trimmed;
}

function checkDescription(description: string | undefined): void {
  if (
    description !== undefined &&
    description.trim().length > DESCRIPTION_MAX
  ) {
    throw new Error(
      `Description must be ${DESCRIPTION_MAX} characters or less`,
    );
  }
}

function groupName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Group name is required");
  if (trimmed.length > NAME_MAX) {
    throw new Error(`Group name must be ${NAME_MAX} characters or less`);
  }
  return trimmed;
}

/** Map the groups table's UNIQUE (grid_id, name) violation to a clear error. */
function groupNameTaken(err: unknown, name: string): unknown {
  return (err as { code?: string } | null)?.code === "23505"
    ? new Error(`A group named "${name}" already exists`)
    : err;
}

/**
 * Initialize the view management system for a specific grid.
 * Consumer calls this once per grid instance with their PGLite instance.
 *
 * Returns a store bundle scoped to the given gridId.
 */
export function initViewStore(
  db: PGliteWithLive,
  gridId: string,
): ViewStoreBundle {
  if (typeof window === "undefined") {
    throw new Error("svelte-gridlite-views requires a browser environment");
  }

  // ─── Stores ───────────────────────────────────────────────────

  const savedViews = writable<SavedView[]>([]);
  const recentViews = writable<SavedView[]>([]);
  const savedGroups = writable<ViewGroup[]>([]);
  const activeViewId = writable<string | null>(null);
  const activeViewModified = writable<boolean>(false);
  const ready = writable<boolean>(false);
  const error = writable<Error | null>(null);

  const activeView: Readable<SavedView | null> = derived(
    [savedViews, activeViewId],
    ([$views, $id]) =>
      $id ? ($views.find((v) => v.id === $id) ?? null) : null,
  );

  // ─── Live query subscriptions ─────────────────────────────────

  let allViewsUnsubscribe: (() => void) | null = null;
  let recentViewsUnsubscribe: (() => void) | null = null;
  let groupsUnsubscribe: (() => void) | null = null;

  let destroyed = false;

  // destroy() can run while init is still awaiting; each step checks the
  // flag and releases what it just started, so no live query outlives it.
  async function setupLiveQueries(): Promise<void> {
    // All views for this grid
    const allViewsResult = await db.live.query<ViewRow>(
      `SELECT * FROM _gridlite_views WHERE grid_id = $1 ORDER BY name`,
      [gridId],
      (results) => {
        savedViews.set(results.rows.map(rowToView));
      },
    );
    allViewsUnsubscribe = allViewsResult.unsubscribe;
    if (destroyed) return;
    // Set initial data
    savedViews.set(allViewsResult.initialResults.rows.map(rowToView));

    // Recent views (last 7 days, top 5)
    const recentViewsResult = await db.live.query<ViewRow>(
      `SELECT * FROM _gridlite_views
			 WHERE grid_id = $1 AND last_used > NOW() - INTERVAL '7 days'
			 ORDER BY last_used DESC LIMIT 5`,
      [gridId],
      (results) => {
        recentViews.set(results.rows.map(rowToView));
      },
    );
    recentViewsUnsubscribe = recentViewsResult.unsubscribe;
    if (destroyed) return;
    recentViews.set(recentViewsResult.initialResults.rows.map(rowToView));

    // All groups for this grid, ordered by sort_order
    const groupsResult = await db.live.query<ViewGroupRow>(
      `SELECT * FROM _gridlite_view_groups WHERE grid_id = $1 ORDER BY sort_order`,
      [gridId],
      (results) => {
        savedGroups.set(results.rows.map(rowToGroup));
      },
    );
    groupsUnsubscribe = groupsResult.unsubscribe;
    if (destroyed) return;
    savedGroups.set(groupsResult.initialResults.rows.map(rowToGroup));
  }

  // ─── Initialization ───────────────────────────────────────────

  // A failed init leaves `ready` false and makes waitForReady() reject with
  // the error (#8). The promise itself never rejects, so an app that never
  // calls waitForReady() gets no unhandled rejection.
  let initError: unknown = null;
  const initPromise = (async () => {
    try {
      await runViewMigrations(db);
      if (destroyed) return;
      await setupLiveQueries();
      if (destroyed) return;
      ready.set(true);
      console.log("[svelte-gridlite-views] Store ready for grid:", gridId);
    } catch (err) {
      initError = err;
      error.set(err instanceof Error ? err : new Error(String(err)));
      console.error("[svelte-gridlite-views] Initialization failed:", err);
    }
  })();

  /** Every async action waits for init and fails with its error, if any. */
  async function whenReady(): Promise<void> {
    await initPromise;
    if (initError) throw initError;
  }

  // ─── Actions ──────────────────────────────────────────────────

  const actions: ViewActions = {
    async save(input: SavedViewInput): Promise<SavedView> {
      await whenReady();
      const name = viewName(input.name);
      checkDescription(input.description);
      const view = await viewDb.saveView(db, gridId, { ...input, name });
      console.log("[svelte-gridlite-views] Saved view:", view.name, view.id);
      return view;
    },

    async load(id: string): Promise<SavedView | undefined> {
      await whenReady();
      await viewDb.touchViewUsage(db, gridId, id);
      const view = await viewDb.loadView(db, gridId, id);

      if (view) {
        activeViewId.set(id);
        activeViewModified.set(false);
        console.log("[svelte-gridlite-views] Loaded view:", view.name);
      } else {
        console.warn("[svelte-gridlite-views] View not found:", id);
      }

      return view;
    },

    async update(id: string, updates): Promise<void> {
      await whenReady();
      const checked = { ...updates };
      if (checked.name !== undefined) checked.name = viewName(checked.name);
      checkDescription(checked.description);
      await viewDb.updateView(db, gridId, id, checked);
      activeViewModified.set(false);
      console.log("[svelte-gridlite-views] Updated view:", id);
    },

    async delete(id: string): Promise<void> {
      await whenReady();
      await viewDb.deleteView(db, gridId, id);

      if (get(activeViewId) === id) {
        activeViewId.set(null);
        activeViewModified.set(false);
      }

      console.log("[svelte-gridlite-views] Deleted view:", id);
    },

    async rename(id: string, newName: string): Promise<void> {
      await whenReady();
      await viewDb.updateView(db, gridId, id, { name: viewName(newName) });
      console.log("[svelte-gridlite-views] Renamed view:", id, "→", newName);
    },

    markModified(): void {
      activeViewModified.set(true);
    },

    clearActive(): void {
      activeViewId.set(null);
      activeViewModified.set(false);
    },

    async nameExists(name: string, excludeId?: string): Promise<boolean> {
      await whenReady();
      return viewDb.nameExists(db, gridId, name, excludeId);
    },

    async getStorageStats(): Promise<{
      count: number;
      limit: number;
      percentFull: number;
    }> {
      await whenReady();
      const count = await viewDb.getViewCount(db, gridId);
      return {
        count,
        limit: VIEW_LIMIT,
        percentFull: Math.round((count / VIEW_LIMIT) * 100),
      };
    },

    async setDefaultView(id: string): Promise<void> {
      await whenReady();
      await viewDb.setDefaultView(db, gridId, id);
      console.log("[svelte-gridlite-views] Set default view:", id);
    },

    async loadDefaultView(): Promise<SavedView | undefined> {
      await whenReady();
      const view = await viewDb.loadDefaultView(db, gridId);
      if (view) {
        activeViewId.set(view.id);
        activeViewModified.set(false);
      }
      return view;
    },

    async waitForReady(): Promise<void> {
      await whenReady();
    },
  };

  // ─── Group Actions ───────────────────────────────────────────

  const groupActions: GroupActions = {
    async createGroup(input: ViewGroupInput): Promise<ViewGroup> {
      await whenReady();
      const name = groupName(input.name);
      let group: ViewGroup;
      try {
        group = await groupDb.createGroup(db, gridId, { ...input, name });
      } catch (err) {
        throw groupNameTaken(err, name);
      }
      console.log(
        "[svelte-gridlite-views] Created group:",
        group.name,
        group.id,
      );
      return group;
    },

    async renameGroup(id: string, newName: string): Promise<void> {
      await whenReady();
      const name = groupName(newName);
      try {
        await groupDb.renameGroup(db, gridId, id, name);
      } catch (err) {
        throw groupNameTaken(err, name);
      }
      console.log("[svelte-gridlite-views] Renamed group:", id, "→", name);
    },

    async updateGroupIcon(id: string, icon: string | null): Promise<void> {
      await whenReady();
      await groupDb.updateGroupIcon(db, gridId, id, icon);
    },

    async deleteGroup(id: string): Promise<void> {
      await whenReady();
      // FK ON DELETE SET NULL handles ungrouping views
      await groupDb.deleteGroup(db, gridId, id);
      console.log("[svelte-gridlite-views] Deleted group:", id);
    },

    async reorderGroups(orderedIds: string[]): Promise<void> {
      await whenReady();
      await groupDb.reorderGroups(db, gridId, orderedIds);
      console.log("[svelte-gridlite-views] Reordered groups");
    },

    async moveViewToGroup(
      viewId: string,
      groupId: string | null,
    ): Promise<void> {
      await whenReady();
      await groupDb.moveViewToGroup(db, gridId, viewId, groupId);
      console.log(
        "[svelte-gridlite-views] Moved view",
        viewId,
        "to group",
        groupId ?? "(ungrouped)",
      );
    },

    async groupNameExists(name: string, excludeId?: string): Promise<boolean> {
      await whenReady();
      return groupDb.groupNameExists(db, gridId, name, excludeId);
    },
  };

  // ─── Cleanup ──────────────────────────────────────────────────

  async function destroy(): Promise<void> {
    destroyed = true;
    await initPromise;
    allViewsUnsubscribe?.();
    recentViewsUnsubscribe?.();
    groupsUnsubscribe?.();
    console.log("[svelte-gridlite-views] Store destroyed for grid:", gridId);
  }

  return {
    savedViews,
    recentViews,
    savedGroups,
    activeViewId,
    activeViewModified,
    activeView,
    ready,
    error: { subscribe: error.subscribe },
    actions,
    groupActions,
    destroy,
  };
}
