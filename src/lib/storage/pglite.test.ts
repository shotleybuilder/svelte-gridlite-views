import { describe, it, expect, beforeEach } from "vitest";
import type { PGliteWithLive } from "@electric-sql/pglite/live";
import { pgliteViewStorage } from "./pglite.js";
import type { ViewStorage } from "./types.js";
import { memoryDb, eventually } from "../../tests/helpers.js";
import { storageContract, viewRecord } from "../../tests/storage-contract.js";
import { byName } from "./rules.js";

storageContract(
  "pglite",
  async () => {
    const storage = pgliteViewStorage(await memoryDb());
    await storage.init?.();
    return storage;
  },
  30_000,
);

describe("pgliteViewStorage", { timeout: 30_000 }, () => {
  let db: PGliteWithLive;
  let s: ViewStorage;

  beforeEach(async () => {
    db = await memoryDb();
    s = pgliteViewStorage(db);
    await s.init?.();
  });

  it("S7a watch fires on a write made with raw SQL, and stops when unsubscribed", async () => {
    let changes = 0;
    const unwatch = await s.watch!("g", () => changes++);
    await new Promise((r) => setTimeout(r, 50));
    expect(changes).toBe(0);

    await db.query(
      `INSERT INTO _gridlite_views (id, grid_id, name) VALUES ('raw', 'g', 'Raw')`,
    );
    await eventually(() => expect(changes).toBe(1));
    await db.query(
      `INSERT INTO _gridlite_view_groups (id, grid_id, name) VALUES ('rg', 'g', 'RG')`,
    );
    await eventually(() => expect(changes).toBe(2));
    // Another grid's write is not this watch's change.
    await db.query(
      `INSERT INTO _gridlite_views (id, grid_id, name) VALUES ('other', 'h', 'Other')`,
    );

    unwatch();
    await db.query(
      `INSERT INTO _gridlite_views (id, grid_id, name) VALUES ('late', 'g', 'Late')`,
    );
    await new Promise((r) => setTimeout(r, 100));
    expect(changes).toBe(2);
  });

  it("S7b a row stored as 0.2.x stored it reads unchanged", async () => {
    await db.query(
      `INSERT INTO _gridlite_views
         (id, grid_id, name, description, filters, filter_logic, sorting, grouping,
          column_visibility, column_order, column_widths, page_size, original_query,
          is_default, usage_count, last_used, created_at, updated_at)
       VALUES ('old', 'g', 'Old', NULL, '[]', 'and', '[]', '[]', '{}', '[]', '{}',
               NULL, NULL, TRUE, 4, '2025-05-06 07:08:09.123',
               '2025-05-06 07:08:09.123', '2025-05-06 07:08:09.123')`,
    );
    expect(await s.loadView("g", "old")).toEqual({
      id: "old",
      gridId: "g",
      groupId: undefined,
      name: "Old",
      description: undefined,
      config: {
        filters: [],
        filterLogic: "and",
        sorting: [],
        grouping: [],
        columnVisibility: {},
        columnOrder: [],
        columnWidths: {},
        pageSize: undefined,
      },
      originalQuery: undefined,
      isDefault: true,
      usageCount: 4,
      lastUsed: "2025-05-06T07:08:09.123Z",
      createdAt: "2025-05-06T07:08:09.123Z",
      updatedAt: "2025-05-06T07:08:09.123Z",
    });
    expect((await s.loadDefaultView("g"))?.id).toBe("old");
  });

  it("S7c a duplicate group name from the table's constraint gets the clear message", async () => {
    await db.query(
      `INSERT INTO _gridlite_view_groups (id, grid_id, name) VALUES ('a', 'g', 'Same'), ('b', 'g', 'Other')`,
    );
    await expect(s.renameGroup("g", "b", "Same")).rejects.toThrow(
      'A group named "Same" already exists',
    );
  });

  it("sorts names in the same order as the in-memory rules", async () => {
    const names = ["b", "B", "a", "A", "_x", "1"];
    for (const name of names) await s.insertView("g", viewRecord({ name }));
    const sorted = names.map((name) => ({ name })).sort(byName);
    expect((await s.loadViews("g")).map((v) => v.name)).toEqual(
      sorted.map((v) => v.name),
    );
  });
});
