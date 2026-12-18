import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { localStorageViewStorage } from "./local.js";
import type { ViewStorage } from "./types.js";
import { storageContract, viewRecord } from "../../tests/storage-contract.js";

/** An in-memory Storage, with a hook to make setItem fail. */
function fakeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    failWith: null as Error | null,
    getItem(k: string) {
      return data.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      if (this.failWith) throw this.failWith;
      data.set(k, String(v));
    },
    removeItem(k: string) {
      data.delete(k);
    },
    clear() {
      data.clear();
    },
    key(i: number) {
      return [...data.keys()][i] ?? null;
    },
    get length() {
      return data.size;
    },
  };
}

let store: ReturnType<typeof fakeStorage>;
let win: EventTarget;

function stubBrowser() {
  store = fakeStorage();
  win = new EventTarget();
  vi.stubGlobal("localStorage", store);
  vi.stubGlobal("window", win);
}

function storageEvent(key: string | null): Event {
  return Object.assign(new Event("storage"), { key });
}

beforeEach(stubBrowser);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

storageContract("localStorage", async () => {
  const storage = localStorageViewStorage();
  await storage.init?.();
  return storage;
});

describe("localStorageViewStorage", () => {
  let s: ViewStorage;

  beforeEach(async () => {
    s = localStorageViewStorage("p");
    await s.init?.();
  });

  it("S6a stores one versioned document per grid, under an encoded key", async () => {
    await s.insertView("a:b", viewRecord({ gridId: "a:b", name: "One" }));
    await s.insertView("a", viewRecord({ gridId: "a", name: "Two" }));
    expect([...store.data.keys()].sort()).toEqual(["p:v1:a", "p:v1:a%3Ab"]);
    const doc = JSON.parse(store.data.get("p:v1:a%3Ab")!);
    expect(doc.schema).toBe(1);
    expect(doc.views.map((v: { name: string }) => v.name)).toEqual(["One"]);
    expect((await s.loadViews("a")).map((v) => v.name)).toEqual(["Two"]);
  });

  it("S6b a corrupt document or an unknown schema reads as empty and refuses writes", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    store.data.set("p:v1:bad", "{not json");
    store.data.set("p:v1:future", JSON.stringify({ schema: 2, views: [] }));

    for (const grid of ["bad", "future"]) {
      expect(await s.loadViews(grid)).toEqual([]);
      await expect(
        s.insertView(grid, viewRecord({ gridId: grid })),
      ).rejects.toThrow(
        `Saved views for this grid are unreadable (key p:v1:${grid})`,
      );
    }
    await s.loadViews("bad");
    expect(warn).toHaveBeenCalledTimes(2);
    expect(store.data.get("p:v1:bad")).toBe("{not json");
  });

  it("S6c a failed setItem (the quota) gives a clear error and keeps the old document", async () => {
    await s.insertView("g", viewRecord({ name: "Kept" }));
    store.failWith = new Error("QuotaExceededError");
    await expect(s.insertView("g", viewRecord())).rejects.toThrow(
      "Saved views could not be stored: QuotaExceededError",
    );
    store.failWith = null;
    expect((await s.loadViews("g")).map((v) => v.name)).toEqual(["Kept"]);
  });

  it("S6d init throws when localStorage is unavailable", async () => {
    vi.stubGlobal("localStorage", undefined);
    await expect(localStorageViewStorage().init!()).rejects.toThrow(
      "localStorage is not available",
    );
    vi.stubGlobal("localStorage", {
      getItem() {
        throw new Error("SecurityError");
      },
    });
    await expect(localStorageViewStorage().init!()).rejects.toThrow(
      "localStorage is not available",
    );
  });

  it("S6e watch fires for its own key (and a clear) only, until unsubscribed", async () => {
    const changes: string[] = [];
    const unwatch = await s.watch!("g", () => changes.push("g"));
    win.dispatchEvent(storageEvent("p:v1:g"));
    win.dispatchEvent(storageEvent("p:v1:h"));
    win.dispatchEvent(storageEvent("other"));
    win.dispatchEvent(storageEvent(null));
    unwatch();
    win.dispatchEvent(storageEvent("p:v1:g"));
    expect(changes).toEqual(["g", "g"]);
  });

  it("S6f column state round-trips with and without a view id, beside the views", async () => {
    const cols = [
      { name: "a", visible: true, width: 10, position: 0, label: null },
    ];
    await s.saveColumnState!("g", cols);
    await s.saveColumnState!("g", [], "v");
    await s.insertView("g", viewRecord());
    expect(await s.loadColumnState!("g")).toEqual(cols);
    expect(await s.loadColumnState!("g", "v")).toEqual([]);
    expect(JSON.parse(store.data.get("p:v1:g")!).columnState).toEqual({
      "": cols,
      v: [],
    });
  });

  it("two storages with different prefixes don't share views", async () => {
    const other = localStorageViewStorage("q");
    await s.insertView("g", viewRecord({ name: "P" }));
    expect(await other.loadViews("g")).toEqual([]);
  });
});
