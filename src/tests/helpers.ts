import { PGlite } from "@electric-sql/pglite";
import { live, type PGliteWithLive } from "@electric-sql/pglite/live";
import type { ViewConfig } from "../lib/types.js";

/** A fresh in-memory PGLite with the live extension. */
export async function memoryDb(): Promise<PGliteWithLive> {
  return (await PGlite.create({ extensions: { live } })) as PGliteWithLive;
}

export function config(overrides: Partial<ViewConfig> = {}): ViewConfig {
  return {
    filters: [],
    filterLogic: "and",
    sorting: [],
    grouping: [],
    columnVisibility: {},
    columnOrder: [],
    columnWidths: {},
    ...overrides,
  };
}

/** Wait until `check` passes (live queries notify asynchronously). */
export async function eventually(
  check: () => void,
  timeoutMs = 2000,
): Promise<void> {
  const start = Date.now();
  for (;;) {
    try {
      check();
      return;
    } catch (err) {
      if (Date.now() - start > timeoutMs) throw err;
      await new Promise((r) => setTimeout(r, 10));
    }
  }
}

/** An in-memory Storage, with a hook to make setItem fail. */
export function fakeLocalStorage() {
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
