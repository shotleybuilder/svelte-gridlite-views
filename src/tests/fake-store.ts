import { writable, derived } from "svelte/store";
import { vi } from "vitest";
import type { SavedView, ViewGroup, ViewStoreBundle } from "../lib/types.js";
import { config } from "./helpers.js";

export function view(over: Partial<SavedView> = {}): SavedView {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    gridId: "g",
    name: "View",
    config: config(),
    isDefault: false,
    usageCount: 0,
    lastUsed: now,
    createdAt: now,
    updatedAt: now,
    ...over,
  };
}

/** A ViewStoreBundle over plain writables, with every action a mock. */
export function fakeStore(
  views: SavedView[] = [],
  groups: ViewGroup[] = [],
  gridId = "g",
) {
  const savedViews = writable(views);
  const activeViewId = writable<string | null>(null);
  const store: ViewStoreBundle = {
    gridId,
    savedViews,
    recentViews: writable<SavedView[]>([]),
    savedGroups: writable(groups),
    activeViewId,
    activeViewModified: writable(false),
    activeView: derived(
      [savedViews, activeViewId],
      ([$v, $id]) => $v.find((x) => x.id === $id) ?? null,
    ),
    ready: writable(true),
    error: writable<Error | null>(null),
    actions: {
      save: vi.fn(async (input) => view({ name: input.name })),
      load: vi.fn(async () => undefined),
      update: vi.fn(async () => {}),
      delete: vi.fn(async () => {}),
      rename: vi.fn(async () => {}),
      markModified: vi.fn(),
      clearActive: vi.fn(),
      nameExists: vi.fn(async () => false),
      getStorageStats: vi.fn(async () => ({
        count: 0,
        limit: 50,
        percentFull: 0,
      })),
      setDefaultView: vi.fn(async () => {}),
      loadDefaultView: vi.fn(async () => undefined),
      waitForReady: vi.fn(async () => {}),
    },
    groupActions: {
      createGroup: vi.fn(async (input) => {
        const now = new Date().toISOString();
        return {
          id: crypto.randomUUID(),
          gridId,
          name: input.name,
          icon: input.icon,
          sortOrder: 0,
          createdAt: now,
          updatedAt: now,
        };
      }),
      renameGroup: vi.fn(async () => {}),
      updateGroupIcon: vi.fn(async () => {}),
      deleteGroup: vi.fn(async () => {}),
      reorderGroups: vi.fn(async () => {}),
      moveViewToGroup: vi.fn(async () => {}),
      groupNameExists: vi.fn(async () => false),
    },
    destroy: vi.fn(async () => {}),
  };
  return store;
}
