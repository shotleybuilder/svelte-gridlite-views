import { describe, it, expect, beforeEach } from "vitest";
import type { PGliteWithLive } from "@electric-sql/pglite/live";
import { runViewMigrations } from "./migrations.js";
import {
  saveView,
  loadView,
  loadViews,
  updateView,
  deleteView,
  touchViewUsage,
  setDefaultView,
  loadDefaultView,
  nameExists,
  getViewCount,
} from "./views.js";
import { memoryDb, config } from "../../tests/helpers.js";

let db: PGliteWithLive;

beforeEach(async () => {
  db = await memoryDb();
  await runViewMigrations(db);
});

describe("views CRUD", () => {
  it("saves a view and reads its config back", async () => {
    const cfg = config({
      filters: [
        { id: "f1", field: "status", operator: "equals", value: "open" },
      ],
      filterLogic: "or",
      sorting: [{ column: "name", direction: "desc" }],
      columnVisibility: { notes: false },
      columnOrder: ["name", "status"],
      columnWidths: { name: 200 },
      pageSize: 50,
    });
    const view = await saveView(db, "grid-a", {
      name: "Open",
      description: "Open items",
      config: cfg,
      originalQuery: "SELECT 1",
    });

    expect(view).toMatchObject({
      gridId: "grid-a",
      name: "Open",
      description: "Open items",
      originalQuery: "SELECT 1",
      isDefault: false,
      usageCount: 0,
      config: cfg,
    });
    expect(view.groupId).toBeUndefined();
    expect(await loadView(db, view.id)).toEqual(view);
  });

  it("lists only the grid's views, by name", async () => {
    await saveView(db, "grid-a", { name: "b", config: config() });
    await saveView(db, "grid-a", { name: "a", config: config() });
    await saveView(db, "grid-b", { name: "c", config: config() });
    expect((await loadViews(db, "grid-a")).map((v) => v.name)).toEqual([
      "a",
      "b",
    ]);
    expect(await getViewCount(db, "grid-a")).toBe(2);
  });

  it("updates name and config; an empty update changes nothing", async () => {
    const v = await saveView(db, "g", { name: "x", config: config() });
    await updateView(db, v.id, {});
    expect((await loadView(db, v.id))?.name).toBe("x");
    await updateView(db, v.id, {
      name: "y",
      config: config({ pageSize: 10 }),
    });
    const after = await loadView(db, v.id);
    expect(after?.name).toBe("y");
    expect(after?.config.pageSize).toBe(10);
  });

  it("deletes a view", async () => {
    const v = await saveView(db, "g", { name: "x", config: config() });
    await deleteView(db, v.id);
    expect(await loadView(db, v.id)).toBeUndefined();
  });

  it("counts usage", async () => {
    const v = await saveView(db, "g", { name: "x", config: config() });
    await touchViewUsage(db, v.id);
    await touchViewUsage(db, v.id);
    expect((await loadView(db, v.id))?.usageCount).toBe(2);
  });

  it("keeps one default per grid", async () => {
    const a = await saveView(db, "g", { name: "a", config: config() });
    const b = await saveView(db, "g", { name: "b", config: config() });
    const other = await saveView(db, "h", { name: "o", config: config() });
    await setDefaultView(db, "h", other.id);
    await setDefaultView(db, "g", a.id);
    await setDefaultView(db, "g", b.id);
    expect((await loadDefaultView(db, "g"))?.id).toBe(b.id);
    expect((await loadView(db, a.id))?.isDefault).toBe(false);
    expect((await loadDefaultView(db, "h"))?.id).toBe(other.id);
  });

  it("checks name uniqueness per grid, with an exclusion", async () => {
    const v = await saveView(db, "g", { name: "x", config: config() });
    expect(await nameExists(db, "g", "x")).toBe(true);
    expect(await nameExists(db, "g", "x", v.id)).toBe(false);
    expect(await nameExists(db, "h", "x")).toBe(false);
  });

  // Finding 1 (session 2026-12-18-devkit-tooling-baseline), fixed in R1:
  // with svelte-gridlite-kit's key (grid_id, id), two grids can hold the same
  // view id, and deleteView / updateView match on id alone. This test passes
  // while the bug exists; when R1 fixes it, `it.fails` turns red: make it `it`.
  it.fails(
    "deleting a view leaves another grid's view with the same id",
    async () => {
      await db.exec(`
      ALTER TABLE _gridlite_views DROP CONSTRAINT _gridlite_views_pkey CASCADE;
      ALTER TABLE _gridlite_views ADD PRIMARY KEY (grid_id, id);
    `);
      await db.query(
        `INSERT INTO _gridlite_views (id, grid_id, name) VALUES ('same', 'g', 'x'), ('same', 'h', 'y')`,
      );
      await deleteView(db, "same");
      expect(await getViewCount(db, "h")).toBe(1);
    },
  );
});
