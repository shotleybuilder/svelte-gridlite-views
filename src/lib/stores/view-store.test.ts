import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { get } from "svelte/store";
import type { PGliteWithLive } from "@electric-sql/pglite/live";
import { initViewStore } from "./view-store.js";
import { memoryDb, config, eventually } from "../../tests/helpers.js";

let db: PGliteWithLive;

beforeEach(async () => {
  // PGLite first: with a window present it takes the browser code path.
  db = await memoryDb();
  // initViewStore refuses to run without a window (SSR guard)
  vi.stubGlobal("window", {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("initViewStore", () => {
  it("throws without a browser", () => {
    vi.unstubAllGlobals();
    expect(() => initViewStore(db, "g")).toThrow(/browser/);
  });

  it("becomes ready after migrations and keeps savedViews live", async () => {
    const store = initViewStore(db, "g");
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
    const store = initViewStore(db, "g");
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
    const store = initViewStore(db, "g");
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
    const store = initViewStore(db, "g");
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

  // #8 (S1 Decision 2): a failed init used to set ready over empty stores.
  it("rejects waitForReady and stays not ready when init fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    // A views table without grid_id: the grid_id index can't be built.
    await db.exec(
      `CREATE TABLE _gridlite_views (id TEXT PRIMARY KEY, name TEXT)`,
    );
    const store = initViewStore(db, "g");
    await expect(store.actions.waitForReady()).rejects.toThrow(/grid_id/);
    expect(get(store.ready)).toBe(false);
    expect(error).toHaveBeenCalled();
    await store.destroy();
  });
});

// #11 (S1 Finding 4): the store trims names and enforces the lengths.
describe("store validation", () => {
  it("T1 save refuses an empty name, a 101-char name and a 501-char description", async () => {
    const store = initViewStore(db, "g");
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
    const store = initViewStore(db, "g");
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
    const store = initViewStore(db, "g");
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
    const store = initViewStore(db, "g");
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
