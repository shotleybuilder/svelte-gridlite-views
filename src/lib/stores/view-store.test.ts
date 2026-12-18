import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { get } from "svelte/store";
import type { PGliteWithLive } from "@electric-sql/pglite/live";
import { initViewStore } from "./view-store.js";
import { saveView } from "../db/views.js";
import { pgliteViewStorage } from "../storage/pglite.js";
import { localStorageViewStorage } from "../storage/local.js";
import type { ViewStorage } from "../storage/types.js";
import {
  memoryDb,
  config,
  eventually,
  fakeLocalStorage,
} from "../../tests/helpers.js";
import { memoryStorage } from "../../tests/memory-storage.js";
import { viewRecord } from "../../tests/storage-contract.js";

let db: PGliteWithLive;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Each storage the store's behaviour is checked over (S8). */
const backends: Array<{
  name: string;
  setup: () => Promise<ViewStorage>;
}> = [
  {
    name: "pglite",
    async setup() {
      // PGLite first: with a window present it takes the browser code path.
      const pg = await memoryDb();
      vi.stubGlobal("window", {});
      return pgliteViewStorage(pg);
    },
  },
  {
    name: "localStorage",
    async setup() {
      vi.stubGlobal("window", new EventTarget());
      vi.stubGlobal("localStorage", fakeLocalStorage());
      return localStorageViewStorage();
    },
  },
];

describe.each(backends)("over $name (S8)", { timeout: 30_000 }, ({ setup }) => {
  let storage: ViewStorage;

  beforeEach(async () => {
    storage = await setup();
  });

  describe("initViewStore", () => {
    it("throws without a browser", () => {
      vi.unstubAllGlobals();
      expect(() => initViewStore(storage, "g")).toThrow(/browser/);
    });

    it("becomes ready after migrations and keeps savedViews live", async () => {
      const store = initViewStore(storage, "g");
      await store.actions.waitForReady();
      expect(get(store.ready)).toBe(true);
      expect(get(store.savedViews)).toEqual([]);

      const v = await store.actions.save({ name: "Mine", config: config() });
      await eventually(() =>
        expect(get(store.savedViews).map((x) => x.id)).toEqual([v.id]),
      );
      await store.destroy();
    });

    it("tracks the active view: load, modify, update, delete", async () => {
      const store = initViewStore(storage, "g");
      await store.actions.waitForReady();
      const v = await store.actions.save({ name: "Mine", config: config() });

      await store.actions.load(v.id);
      expect(get(store.activeViewId)).toBe(v.id);
      await eventually(() => expect(get(store.activeView)?.id).toBe(v.id));
      await eventually(() =>
        expect(get(store.recentViews).map((x) => x.id)).toEqual([v.id]),
      );

      store.actions.markModified();
      expect(get(store.activeViewModified)).toBe(true);
      await store.actions.update(v.id, { config: config({ pageSize: 5 }) });
      expect(get(store.activeViewModified)).toBe(false);

      await store.actions.delete(v.id);
      expect(get(store.activeViewId)).toBeNull();
      await eventually(() => expect(get(store.savedViews)).toEqual([]));
      await store.destroy();
    });

    it("loads the default view and reports storage stats", async () => {
      const store = initViewStore(storage, "g");
      await store.actions.waitForReady();
      const v = await store.actions.save({ name: "Mine", config: config() });
      await store.actions.setDefaultView(v.id);
      store.actions.clearActive();
      expect((await store.actions.loadDefaultView())?.id).toBe(v.id);
      expect(get(store.activeViewId)).toBe(v.id);
      expect(await store.actions.getStorageStats()).toEqual({
        count: 1,
        limit: 50,
        percentFull: 2,
      });
      await store.destroy();
    });

    it("validates group input and keeps savedGroups live", async () => {
      const store = initViewStore(storage, "g");
      await store.actions.waitForReady();
      await expect(
        store.groupActions.createGroup({ name: "  " }),
      ).rejects.toThrow(/required/);
      await expect(
        store.groupActions.createGroup({ name: "x".repeat(101) }),
      ).rejects.toThrow(/100/);
      const g = await store.groupActions.createGroup({ name: "Team" });
      await eventually(() =>
        expect(get(store.savedGroups).map((x) => x.id)).toEqual([g.id]),
      );
      await store.destroy();
    });
  });

  // #11 (S1 Finding 4): the store trims names and enforces the lengths.
  describe("store validation", () => {
    it("T1 save refuses an empty name, a 101-char name and a 501-char description", async () => {
      const store = initViewStore(storage, "g");
      await store.actions.waitForReady();
      await expect(
        store.actions.save({ name: "   ", config: config() }),
      ).rejects.toThrow("View name is required");
      await expect(
        store.actions.save({ name: "x".repeat(101), config: config() }),
      ).rejects.toThrow("View name must be 100 characters or less");
      await expect(
        store.actions.save({
          name: "ok",
          description: "d".repeat(501),
          config: config(),
        }),
      ).rejects.toThrow("Description must be 500 characters or less");
      await store.destroy();
    });

    it("T2 save trims the name and stores an empty description as none", async () => {
      const store = initViewStore(storage, "g");
      await store.actions.waitForReady();
      const v = await store.actions.save({
        name: "  Mine  ",
        description: "",
        config: config(),
      });
      expect(v.name).toBe("Mine");
      expect(v.description).toBeUndefined();
      await store.destroy();
    });

    it("T9 rename and update refuse a 101-char name and an empty name", async () => {
      const store = initViewStore(storage, "g");
      await store.actions.waitForReady();
      const v = await store.actions.save({ name: "Mine", config: config() });
      await expect(store.actions.rename(v.id, "x".repeat(101))).rejects.toThrow(
        "View name must be 100 characters or less",
      );
      await expect(store.actions.rename(v.id, "  ")).rejects.toThrow(
        "View name is required",
      );
      await expect(
        store.actions.update(v.id, { name: "x".repeat(101) }),
      ).rejects.toThrow("View name must be 100 characters or less");
      await expect(store.actions.update(v.id, { name: "" })).rejects.toThrow(
        "View name is required",
      );
      await store.destroy();
    });

    it("T14 groups: names are trimmed and duplicates refused by name", async () => {
      const store = initViewStore(storage, "g");
      await store.actions.waitForReady();
      const team = await store.groupActions.createGroup({ name: "  Team  " });
      expect(team.name).toBe("Team");
      await expect(
        store.groupActions.createGroup({ name: "Team" }),
      ).rejects.toThrow('A group named "Team" already exists');
      const other = await store.groupActions.createGroup({ name: "Other" });
      await expect(
        store.groupActions.renameGroup(other.id, " Team "),
      ).rejects.toThrow('A group named "Team" already exists');
      await store.groupActions.renameGroup(other.id, "  Renamed ");
      expect(await store.groupActions.groupNameExists("Renamed")).toBe(true);
      await store.destroy();
    });
  });
});

// #11 (S1 Findings 5, 6; Decision 2): init, destroy and the error store.
describe("store lifecycle (pglite)", { timeout: 30_000 }, () => {
  beforeEach(async () => {
    db = await memoryDb();
    vi.stubGlobal("window", {});
  });

  // #8 (S1 Decision 2): a failed init used to set ready over empty stores.
  it("rejects waitForReady and stays not ready when init fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    // A views table without grid_id: the grid_id index can't be built.
    await db.exec(
      `CREATE TABLE _gridlite_views (id TEXT PRIMARY KEY, name TEXT)`,
    );
    const store = initViewStore(pgliteViewStorage(db), "g");
    await expect(store.actions.waitForReady()).rejects.toThrow(/grid_id/);
    expect(get(store.ready)).toBe(false);
    expect(get(store.error)?.message).toMatch(/grid_id/);
    expect(error).toHaveBeenCalled();
    await store.destroy();
  });

  it("T20a destroy straight after init starts no live query", async () => {
    const store = initViewStore(pgliteViewStorage(db), "g");
    await store.destroy();
    await saveView(db, "g", { name: "late", config: config() });
    await new Promise((r) => setTimeout(r, 300));
    expect(get(store.savedViews)).toEqual([]);
    expect(get(store.ready)).toBe(false);
  });

  it("T20b an action called before ready waits and succeeds", async () => {
    // On a kit-created table the save's INSERT would reach PGLite before the
    // migrations' ADD COLUMNs; on a fresh database the first CREATE TABLE
    // already makes the whole table, so it can't show the race.
    await db.exec(`
      CREATE TABLE _gridlite_views (
        id TEXT NOT NULL, grid_id TEXT NOT NULL, name TEXT NOT NULL,
        description TEXT, filters JSONB DEFAULT '[]', filter_logic TEXT DEFAULT 'and',
        sorting JSONB DEFAULT '[]', grouping JSONB DEFAULT '[]',
        column_visibility JSONB DEFAULT '{}', column_order JSONB DEFAULT '[]',
        is_default BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        aggregate_filters JSONB DEFAULT '[]', PRIMARY KEY (grid_id, id)
      )
    `);
    const store = initViewStore(pgliteViewStorage(db), "g");
    const v = await store.actions.save({ name: "Early", config: config() });
    expect(v.name).toBe("Early");
    await store.destroy();
  });

  it("T20c after a failed init, actions reject and error holds the error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await db.exec(
      `CREATE TABLE _gridlite_views (id TEXT PRIMARY KEY, name TEXT)`,
    );
    const store = initViewStore(pgliteViewStorage(db), "g");
    await expect(
      store.actions.save({ name: "x", config: config() }),
    ).rejects.toThrow(/grid_id/);
    expect(get(store.error)?.message).toMatch(/grid_id/);
    await store.destroy();
  });

  it("T20d error is null after a successful init", async () => {
    const store = initViewStore(pgliteViewStorage(db), "g");
    await store.actions.waitForReady();
    expect(get(store.error)).toBeNull();
    await store.destroy();
  });
});

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

describe("store over ViewStorage (S9)", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.stubGlobal("window", {});
  });

  it("S9a the deprecated initViewStore(db, id) still works and warns once", async () => {
    // PGLite first: with a window present it takes the browser code path.
    vi.unstubAllGlobals();
    const pg = await memoryDb();
    vi.stubGlobal("window", {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = initViewStore(pg, "a");
    const b = initViewStore(pg, "b");
    await a.actions.waitForReady();
    await b.actions.waitForReady();
    const v = await a.actions.save({ name: "Old style", config: config() });
    expect(get(a.savedViews).map((x) => x.id)).toEqual([v.id]);
    expect(get(b.savedViews)).toEqual([]);
    const deprecations = warn.mock.calls.filter((c) =>
      String(c[0]).includes("deprecated"),
    );
    expect(deprecations).toHaveLength(1);
    expect(String(deprecations[0][0])).toContain("pgliteViewStorage(db)");
    await a.destroy();
    await b.destroy();
  });

  it("S9b recentViews: used in the last 7 days, newest first, at most 5", async () => {
    const storage = memoryStorage();
    const daysAgo = (d: number) =>
      new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString();
    for (const [name, d] of [
      ["eight", 8],
      ["one", 1],
      ["six", 6],
      ["two", 2],
      ["zero", 0],
      ["three", 3],
      ["five", 5],
    ] as const) {
      await storage.insertView("g", viewRecord({ name, lastUsed: daysAgo(d) }));
    }
    const store = initViewStore(storage, "g");
    await store.actions.waitForReady();
    expect(get(store.recentViews).map((v) => v.name)).toEqual([
      "zero",
      "one",
      "two",
      "three",
      "five",
    ]);
    await store.destroy();
  });

  it("S9c a slow refresh started first never overwrites a later one", async () => {
    const base = memoryStorage();
    let gate: ReturnType<typeof deferred> | null = null;
    let trigger: () => void = () => {};
    const storage: ViewStorage = {
      ...base,
      async loadViews(gridId) {
        const snapshot = await base.loadViews(gridId); // read now…
        const g = gate;
        gate = null;
        if (g) await g.promise; // …land late
        return snapshot;
      },
      async watch(_gridId, onChange) {
        trigger = onChange;
        return () => {};
      },
    };
    const store = initViewStore(storage, "g");
    await store.actions.waitForReady();

    const slow = deferred();
    gate = slow;
    trigger(); // refresh 1 reads the empty grid, then waits
    const v = await store.actions.save({ name: "New", config: config() });
    expect(get(store.savedViews).map((x) => x.id)).toEqual([v.id]);

    slow.resolve();
    await new Promise((r) => setTimeout(r, 20));
    expect(get(store.savedViews).map((x) => x.id)).toEqual([v.id]);
    await store.destroy();
  });

  it("S9d nothing is set after destroy, and the watch is stopped", async () => {
    const base = memoryStorage();
    let gate: ReturnType<typeof deferred> | null = null;
    let trigger: () => void = () => {};
    let unwatched = false;
    const storage: ViewStorage = {
      ...base,
      async loadViews(gridId) {
        const g = gate;
        gate = null;
        if (g) await g.promise;
        return base.loadViews(gridId);
      },
      async watch(_gridId, onChange) {
        trigger = onChange;
        return () => {
          unwatched = true;
        };
      },
    };
    const store = initViewStore(storage, "g");
    await store.actions.waitForReady();

    const slow = deferred();
    gate = slow;
    trigger();
    await store.destroy();
    expect(unwatched).toBe(true);
    await base.insertView("g", viewRecord({ name: "After" }));
    slow.resolve();
    await new Promise((r) => setTimeout(r, 20));
    expect(get(store.savedViews)).toEqual([]);
  });

  it("S9e a storage without watch still updates the stores after each write", async () => {
    const { watch: _unused, ...rest } = localStorageViewStorage();
    void _unused;
    vi.stubGlobal("localStorage", fakeLocalStorage());
    const store = initViewStore(rest, "g");
    await store.actions.waitForReady();
    const g = await store.groupActions.createGroup({ name: "G" });
    const v = await store.actions.save({ name: "V", config: config() });
    await store.groupActions.moveViewToGroup(v.id, g.id);
    expect(get(store.savedViews)[0].groupId).toBe(g.id);
    expect(get(store.savedGroups).map((x) => x.name)).toEqual(["G"]);
    await store.destroy();
  });

  it("a storage whose init fails sets error and keeps ready false", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("localStorage", undefined);
    const store = initViewStore(localStorageViewStorage(), "g");
    await expect(store.actions.waitForReady()).rejects.toThrow(
      "localStorage is not available",
    );
    expect(get(store.ready)).toBe(false);
    expect(get(store.error)?.message).toBe("localStorage is not available");
    await store.destroy();
  });
});
