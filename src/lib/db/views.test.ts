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

// #11 (S1 Findings 4, 6): limits and name uniqueness are enforced atomically
// in the db layer; stored rows that break the rules stay usable.
describe("limits and names (db layer)", () => {
  async function fill(gridId: string, n: number) {
    for (let i = 0; i < n; i++) {
      await saveView(db, gridId, { name: `v${i}`, config: config() });
    }
  }

  it("T3 refuses a 51st view in a grid, while another grid still saves", async () => {
    await fill("g", 50);
    await expect(
      saveView(db, "g", { name: "extra", config: config() }),
    ).rejects.toThrow("View limit reached (50 views per grid)");
    expect(await getViewCount(db, "g")).toBe(50);
    await saveView(db, "h", { name: "extra", config: config() });
    expect(await getViewCount(db, "h")).toBe(1);
  });

  it("T4 refuses a duplicate name in a grid, while another grid takes it", async () => {
    await saveView(db, "g", { name: "x", config: config() });
    await expect(
      saveView(db, "g", { name: "x", config: config() }),
    ).rejects.toThrow('A view named "x" already exists');
    await saveView(db, "h", { name: "x", config: config() });
    expect(await getViewCount(db, "g")).toBe(1);
    expect(await getViewCount(db, "h")).toBe(1);
  });

  it("T5 two concurrent saves at 49 views leave exactly 50", async () => {
    await fill("g", 49);
    const results = await Promise.allSettled([
      saveView(db, "g", { name: "a", config: config() }),
      saveView(db, "g", { name: "b", config: config() }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect((rejected as PromiseRejectedResult).reason.message).toBe(
      "View limit reached (50 views per grid)",
    );
    expect(await getViewCount(db, "g")).toBe(50);
  });

  it("T6 two concurrent saves of the same name leave one", async () => {
    const results = await Promise.allSettled([
      saveView(db, "g", { name: "same", config: config() }),
      saveView(db, "g", { name: "same", config: config() }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect((rejected as PromiseRejectedResult).reason.message).toBe(
      'A view named "same" already exists',
    );
    expect(await getViewCount(db, "g")).toBe(1);
  });

  it("T7 refuses a rename to another view's name; its own name passes", async () => {
    const a = await saveView(db, "g", { name: "x", config: config() });
    const b = await saveView(db, "g", { name: "y", config: config() });
    await expect(updateView(db, "g", b.id, { name: "x" })).rejects.toThrow(
      'A view named "x" already exists',
    );
    expect((await loadView(db, "g", b.id))?.name).toBe("y");
    await updateView(db, "g", a.id, {
      name: "x",
      config: config({ pageSize: 7 }),
    });
    expect((await loadView(db, "g", a.id))?.config.pageSize).toBe(7);
  });

  it("T8 an update of an unknown id throws; an empty update stays a no-op", async () => {
    await expect(updateView(db, "g", "nope", { name: "z" })).rejects.toThrow(
      "View not found in this grid",
    );
    await expect(updateView(db, "g", "nope", {})).resolves.toBeUndefined();
  });

  it("T10 two stored views with the same name both take a config-only update", async () => {
    await db.query(
      `INSERT INTO _gridlite_views (id, grid_id, name) VALUES ('d1', 'g', 'dup'), ('d2', 'g', 'dup')`,
    );
    await updateView(db, "g", "d1", { config: config({ pageSize: 5 }) });
    await updateView(db, "g", "d2", { config: config({ pageSize: 6 }) });
    expect((await loadView(db, "g", "d1"))?.config.pageSize).toBe(5);
    expect((await loadView(db, "g", "d2"))?.config.pageSize).toBe(6);
  });

  it("T11 a stored 120-char name loads and takes a config-only update", async () => {
    const long = "x".repeat(120);
    await db.query(
      `INSERT INTO _gridlite_views (id, grid_id, name) VALUES ('long', 'g', $1)`,
      [long],
    );
    expect((await loadView(db, "g", "long"))?.name).toBe(long);
    await updateView(db, "g", "long", { config: config({ pageSize: 9 }) });
    expect((await loadView(db, "g", "long"))?.config.pageSize).toBe(9);
  });
});

// #11 (S1 Finding 6): defaults are set in one statement.
describe("default view", () => {
  it("T17 setDefaultView for another grid's id throws and changes nothing", async () => {
    const a = await saveView(db, "g", { name: "a", config: config() });
    const b = await saveView(db, "h", { name: "b", config: config() });
    await setDefaultView(db, "g", a.id);
    await setDefaultView(db, "h", b.id);
    await expect(setDefaultView(db, "g", b.id)).rejects.toThrow(
      "View not found in this grid",
    );
    expect((await loadDefaultView(db, "g"))?.id).toBe(a.id);
    expect((await loadDefaultView(db, "h"))?.id).toBe(b.id);
  });

  it("T18 two concurrent setDefaultView calls leave exactly one default", async () => {
    const a = await saveView(db, "g", { name: "a", config: config() });
    const b = await saveView(db, "g", { name: "b", config: config() });
    await Promise.all([
      setDefaultView(db, "g", a.id),
      setDefaultView(db, "g", b.id),
    ]);
    const r = await db.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM _gridlite_views WHERE grid_id = 'g' AND is_default`,
    );
    expect(r.rows[0].n).toBe(1);
  });
});

// #11 (S1 Findings 4, 7): rows svelte-gridlite-kit wrote count toward the
// limit, and a kit-created table reads timestamps as ISO strings.
describe("kit-created table", () => {
  it("T12 on a kit-created table, kit rows count toward the limit and read as ISO", async () => {
    const kit = await memoryDb();
    await kit.exec(`
      CREATE TABLE _gridlite_views (
        id TEXT NOT NULL,
        grid_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        filters JSONB DEFAULT '[]',
        filter_logic TEXT DEFAULT 'and',
        sorting JSONB DEFAULT '[]',
        grouping JSONB DEFAULT '[]',
        column_visibility JSONB DEFAULT '{}',
        column_order JSONB DEFAULT '[]',
        is_default BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        aggregate_filters JSONB DEFAULT '[]',
        PRIMARY KEY (grid_id, id)
      );
      INSERT INTO _gridlite_views (id, grid_id, name)
        SELECT 'k' || i, 'g', 'kit ' || i FROM generate_series(1, 49) AS i;
    `);
    await runViewMigrations(kit);
    const mine = await saveView(kit, "g", { name: "mine", config: config() });
    expect(mine.lastUsed).toMatch(/Z$/);
    await expect(
      saveView(kit, "g", { name: "one more", config: config() }),
    ).rejects.toThrow("View limit reached (50 views per grid)");
    const all = await loadViews(kit, "g");
    expect(all).toHaveLength(50);
    expect(all.every((v) => typeof v.createdAt === "string")).toBe(true);
  });
});
