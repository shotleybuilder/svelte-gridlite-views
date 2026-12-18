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
    expect(await loadView(db, "grid-a", view.id)).toEqual(view);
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
    await updateView(db, "g", v.id, {});
    expect((await loadView(db, "g", v.id))?.name).toBe("x");
    await updateView(db, "g", v.id, {
      name: "y",
      config: config({ pageSize: 10 }),
    });
    const after = await loadView(db, "g", v.id);
    expect(after?.name).toBe("y");
    expect(after?.config.pageSize).toBe(10);
  });

  it("deletes a view", async () => {
    const v = await saveView(db, "g", { name: "x", config: config() });
    await deleteView(db, "g", v.id);
    expect(await loadView(db, "g", v.id)).toBeUndefined();
  });

  it("counts usage", async () => {
    const v = await saveView(db, "g", { name: "x", config: config() });
    await touchViewUsage(db, "g", v.id);
    await touchViewUsage(db, "g", v.id);
    expect((await loadView(db, "g", v.id))?.usageCount).toBe(2);
  });

  it("keeps one default per grid", async () => {
    const a = await saveView(db, "g", { name: "a", config: config() });
    const b = await saveView(db, "g", { name: "b", config: config() });
    const other = await saveView(db, "h", { name: "o", config: config() });
    await setDefaultView(db, "h", other.id);
    await setDefaultView(db, "g", a.id);
    await setDefaultView(db, "g", b.id);
    expect((await loadDefaultView(db, "g"))?.id).toBe(b.id);
    expect((await loadView(db, "g", a.id))?.isDefault).toBe(false);
    expect((await loadDefaultView(db, "h"))?.id).toBe(other.id);
  });

  it("checks name uniqueness per grid, with an exclusion", async () => {
    const v = await saveView(db, "g", { name: "x", config: config() });
    expect(await nameExists(db, "g", "x")).toBe(true);
    expect(await nameExists(db, "g", "x", v.id)).toBe(false);
    expect(await nameExists(db, "h", "x")).toBe(false);
  });
});

// #7 (S0 Finding 1): with svelte-gridlite-kit's key (grid_id, id), two grids
// can hold the same view id. Every read and write must touch only the
// caller's grid's row.
describe("views are scoped by grid", () => {
  beforeEach(async () => {
    // svelte-gridlite-kit's migration 4, as it runs it (no CASCADE)
    await db.exec(`
      ALTER TABLE _gridlite_views DROP CONSTRAINT IF EXISTS _gridlite_views_pkey;
      ALTER TABLE _gridlite_views ADD PRIMARY KEY (grid_id, id);
    `);
    await db.query(
      `INSERT INTO _gridlite_views (id, grid_id, name) VALUES ('same', 'g', 'x'), ('same', 'h', 'y')`,
    );
  });

  async function row(gridId: string) {
    const r = await db.query<{
      name: string;
      usage_count: number;
      is_default: boolean;
    }>(
      `SELECT name, usage_count, is_default FROM _gridlite_views WHERE grid_id = $1 AND id = 'same'`,
      [gridId],
    );
    return r.rows[0];
  }

  it("loads the caller's grid's view", async () => {
    expect((await loadView(db, "g", "same"))?.name).toBe("x");
    expect((await loadView(db, "h", "same"))?.name).toBe("y");
    expect(await loadView(db, "k", "same")).toBeUndefined();
  });

  it("updates only the caller's grid's view", async () => {
    await updateView(db, "g", "same", { name: "z" });
    expect((await row("g")).name).toBe("z");
    expect((await row("h")).name).toBe("y");
  });

  it("deletes only the caller's grid's view", async () => {
    await deleteView(db, "g", "same");
    expect(await getViewCount(db, "g")).toBe(0);
    expect(await getViewCount(db, "h")).toBe(1);
  });

  it("counts usage only on the caller's grid's view", async () => {
    await touchViewUsage(db, "g", "same");
    expect((await row("g")).usage_count).toBe(1);
    expect((await row("h")).usage_count).toBe(0);
  });

  it("sets the default only in the caller's grid", async () => {
    await setDefaultView(db, "g", "same");
    expect((await row("g")).is_default).toBe(true);
    expect((await row("h")).is_default).toBe(false);
  });
});
