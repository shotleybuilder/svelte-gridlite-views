/**
 * View Store Factory
 *
 * Creates a grid-scoped bundle of Svelte stores and CRUD actions over a
 * ViewStorage (#6). Each grid gets its own independent store instance via
 * initViewStore(). The stores hold a cache of the grid's views and groups,
 * refreshed after every write and whenever the storage reports a change.
 */

import { writable, derived, get } from "svelte/store";
import type { Readable } from "svelte/store";
import type { PGliteWithLive } from "@electric-sql/pglite/live";
import type {
  SavedView,
  SavedViewInput,
  ViewStoreBundle,
  ViewActions,
  ViewGroup,
  ViewGroupInput,
  GroupActions,
} from "../types.js";
import type { ViewStorage } from "../storage/types.js";
import { pgliteViewStorage } from "../storage/pglite.js";
import { VIEW_LIMIT, NAME_MAX, DESCRIPTION_MAX } from "../db/limits.js";

// ─── Validation (the storage enforces counts and name uniqueness) ──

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

// ─── Recent views (as the 0.2 SQL: last 7 days, newest first, top 5) ──

const RECENT_DAYS = 7;
const RECENT_COUNT = 5;

function recentOf(views: SavedView[]): SavedView[] {
  const since = Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000;
  return views
    .filter((v) => new Date(v.lastUsed).getTime() > since)
    .sort(
      (a, b) => new Date(b.lastUsed).getTime() - new Date(a.lastUsed).getTime(),
    )
    .slice(0, RECENT_COUNT);
}

// ─── The deprecated PGLite overload ──────────────────────────────

let warnedPglite = false;

function isPglite(arg: unknown): arg is PGliteWithLive {
  const live = (arg as { live?: { query?: unknown } } | null)?.live;
  return typeof live?.query === "function";
}

function toStorage(arg: ViewStorage | PGliteWithLive): ViewStorage {
  if (!isPglite(arg)) return arg;
  if (!warnedPglite) {
    warnedPglite = true;
    console.warn(
      "[svelte-gridlite-views] initViewStore(db, gridId) is deprecated: " +
        "use initViewStore(pgliteViewStorage(db), gridId). " +
        "The PGLite overload will be removed in 0.4.0.",
    );
  }
  return pgliteViewStorage(arg);
}

/**
 * Initialize the view management system for a specific grid.
 * Call it once per grid instance, with the storage that keeps its views:
 * `pgliteViewStorage(db)`, `localStorageViewStorage()` or your own.
 *
 * Passing a PGLite instance directly still works for 0.3.x, with a warning.
 */
export function initViewStore(
  storage: ViewStorage,
  gridId: string,
): ViewStoreBundle;
/** @deprecated Use `initViewStore(pgliteViewStorage(db), gridId)`; removed in 0.4.0. */
export function initViewStore(
  db: PGliteWithLive,
  gridId: string,
): ViewStoreBundle;
export function initViewStore(
  storageOrDb: ViewStorage | PGliteWithLive,
  gridId: string,
): ViewStoreBundle {
  if (typeof window === "undefined") {
    throw new Error("svelte-gridlite-views requires a browser environment");
  }
  const storage = toStorage(storageOrDb);

  // ─── Stores ───────────────────────────────────────────────────

  const savedViews = writable<SavedView[]>([]);
  const savedGroups = writable<ViewGroup[]>([]);
  const activeViewId = writable<string | null>(null);
  const activeViewModified = writable<boolean>(false);
  const ready = writable<boolean>(false);
  const error = writable<Error | null>(null);

  const recentViews: Readable<SavedView[]> = derived(savedViews, recentOf);

  const activeView: Readable<SavedView | null> = derived(
    [savedViews, activeViewId],
    ([$views, $id]) =>
      $id ? ($views.find((v) => v.id === $id) ?? null) : null,
  );

  let destroyed = false;
  let unwatch: (() => void) | null = null;

  // ─── Refresh ──────────────────────────────────────────────────

  // Each refresh takes a ticket; only the latest started may set the
  // stores, so a slow, stale read never lands after a newer one. A refresh
  // that was overtaken waits for the latest, so a write's own refresh
  // never returns before the stores hold its result.
  let ticket = 0;
  let latest: Promise<void> = Promise.resolve();

  function refresh(): Promise<void> {
    const mine = ++ticket;
    const run = (async () => {
      const [views, groups] = await Promise.all([
        storage.loadViews(gridId),
        storage.loadGroups(gridId),
      ]);
      if (destroyed) return;
      if (mine !== ticket) {
        await latest.catch(() => {});
        return;
      }
      savedViews.set(views);
      savedGroups.set(groups);
    })();
    latest = run;
    return run;
  }

  /** A change reported by the storage: refresh, logging any failure. */
  function onChange(): void {
    refresh().catch((err) =>
      console.error("[svelte-gridlite-views] Refresh failed:", err),
    );
  }

  // ─── Initialization ───────────────────────────────────────────

  // A failed init leaves `ready` false and makes waitForReady() reject with
  // the error (#8). The promise itself never rejects, so an app that never
  // calls waitForReady() gets no unhandled rejection. destroy() can run
  // while init is still awaiting: each step checks the flag, and a watch
  // started after it is stopped at once.
  let initError: unknown = null;
  const initPromise = (async () => {
    try {
      await storage.init?.();
      if (destroyed) return;
      await refresh();
      if (destroyed) return;
      const stop = (await storage.watch?.(gridId, onChange)) ?? null;
      if (destroyed) {
        stop?.();
        return;
      }
      unwatch = stop;
      ready.set(true);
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

  /** Run a write, then refresh the stores from the storage. */
  async function write<T>(run: () => Promise<T>): Promise<T> {
    await whenReady();
    const result = await run();
    await refresh();
    return result;
  }

  // ─── Actions ──────────────────────────────────────────────────

  const actions: ViewActions = {
    async save(input: SavedViewInput): Promise<SavedView> {
      await whenReady();
      const name = viewName(input.name);
      checkDescription(input.description);
      const now = new Date().toISOString();
      return write(() =>
        storage.insertView(gridId, {
          id: crypto.randomUUID(),
          gridId,
          name,
          description: input.description?.trim() || undefined,
          config: input.config,
          originalQuery: input.originalQuery,
          isDefault: false,
          usageCount: 0,
          lastUsed: now,
          createdAt: now,
          updatedAt: now,
        }),
      );
    },

    async load(id: string): Promise<SavedView | undefined> {
      const view = await write(async () => {
        await storage.touchView(gridId, id);
        return storage.loadView(gridId, id);
      });

      if (view) {
        activeViewId.set(id);
        activeViewModified.set(false);
      } else {
        console.warn("[svelte-gridlite-views] View not found:", id);
      }

      return view ?? undefined;
    },

    async update(id: string, updates): Promise<void> {
      await whenReady();
      const checked = { ...updates };
      if (checked.name !== undefined) checked.name = viewName(checked.name);
      checkDescription(checked.description);
      await write(() => storage.updateView(gridId, id, checked));
      activeViewModified.set(false);
    },

    async delete(id: string): Promise<void> {
      await write(() => storage.deleteView(gridId, id));

      if (get(activeViewId) === id) {
        activeViewId.set(null);
        activeViewModified.set(false);
      }
    },

    async rename(id: string, newName: string): Promise<void> {
      await whenReady();
      const name = viewName(newName);
      await write(() => storage.updateView(gridId, id, { name }));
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
      return get(savedViews).some((v) => v.name === name && v.id !== excludeId);
    },

    async getStorageStats(): Promise<{
      count: number;
      limit: number;
      percentFull: number;
    }> {
      await whenReady();
      const count = get(savedViews).length;
      return {
        count,
        limit: VIEW_LIMIT,
        percentFull: Math.round((count / VIEW_LIMIT) * 100),
      };
    },

    async setDefaultView(id: string): Promise<void> {
      await write(() => storage.setDefaultView(gridId, id));
    },

    async loadDefaultView(): Promise<SavedView | undefined> {
      await whenReady();
      const view = await storage.loadDefaultView(gridId);
      if (view) {
        activeViewId.set(view.id);
        activeViewModified.set(false);
      }
      return view ?? undefined;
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
      const now = new Date().toISOString();
      return write(() =>
        storage.insertGroup(gridId, {
          id: crypto.randomUUID(),
          gridId,
          name,
          icon: input.icon,
          createdAt: now,
          updatedAt: now,
        }),
      );
    },

    async renameGroup(id: string, newName: string): Promise<void> {
      await whenReady();
      const name = groupName(newName);
      await write(() => storage.renameGroup(gridId, id, name));
    },

    async updateGroupIcon(id: string, icon: string | null): Promise<void> {
      await write(() => storage.updateGroupIcon(gridId, id, icon));
    },

    async deleteGroup(id: string): Promise<void> {
      // The storage ungroups the group's views.
      await write(() => storage.deleteGroup(gridId, id));
    },

    async reorderGroups(orderedIds: string[]): Promise<void> {
      await write(() => storage.reorderGroups(gridId, orderedIds));
    },

    async moveViewToGroup(
      viewId: string,
      groupId: string | null,
    ): Promise<void> {
      await write(() => storage.moveViewToGroup(gridId, viewId, groupId));
    },

    async groupNameExists(name: string, excludeId?: string): Promise<boolean> {
      await whenReady();
      return get(savedGroups).some(
        (g) => g.name === name && g.id !== excludeId,
      );
    },
  };

  // ─── Cleanup ──────────────────────────────────────────────────

  async function destroy(): Promise<void> {
    destroyed = true;
    await initPromise;
    unwatch?.();
    unwatch = null;
  }

  return {
    gridId,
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
