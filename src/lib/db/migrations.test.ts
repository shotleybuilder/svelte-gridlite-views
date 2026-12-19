import { describe, it, expect } from "vitest";
import { runViewMigrations } from "./migrations.js";
import { loadView, updateView } from "./views.js";
import { config } from "../../tests/helpers.js";
import { memoryDb } from "../../tests/helpers.js";

async function columns(
  db: Awaited<ReturnType<typeof memoryDb>>,
  table: string,
) {
  const r = await db.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns WHERE table_name = $1`,
    [table],
  );
  return r.rows.map((c) => c.column_name).sort();
}

describe("runViewMigrations", () => {
  it("creates both tables on an empty database", async () => {
    const db = await memoryDb();
    await runViewMigrations(db);
    expect(await columns(db, "_gridlite_views")).toEqual(
      expect.arrayContaining([
        "id",
        "grid_id",
        "group_id",
        "name",
        "filters",
        "column_widths",
        "usage_count",
        "last_used",
        "is_default",
      ]),
    );
    expect(await columns(db, "_gridlite_view_groups")).toEqual(
      expect.arrayContaining(["id", "grid_id", "name", "icon", "sort_order"]),
    );
  });

  it("is idempotent", async () => {
    const db = await memoryDb();
    await runViewMigrations(db);
    await runViewMigrations(db);
    const before = await columns(db, "_gridlite_views");
    await runViewMigrations(db);
    expect(await columns(db, "_gridlite_views")).toEqual(before);
  });

  // #8 (S0 Finding 2): the last_used index used to be created before the
  // ADD COLUMN that adds last_used, so this threw on a kit-created table.
  it("extends a views table that svelte-gridlite-kit created first (kit migrations 1–4)", async () => {
    const db = await memoryDb();
    // The shape svelte-gridlite-kit's pglite adapter leaves after its
    // migration 4 (packages/pglite/src/migrations.ts): no usage, width,
    // page-size or group columns, and the key (grid_id, id).
    await db.exec(`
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
    `);
    await runViewMigrations(db);
    expect(await columns(db, "_gridlite_views")).toEqual(
      expect.arrayContaining([
        "aggregate_filters",
        "usage_count",
        "last_used",
        "original_query",
        "column_widths",
        "page_size",
        "group_id",
      ]),
    );

    // aggregate_filters is the kit's column, and views' too since 0.4 (#13):
    // a view the kit stored reads with its aggregate filters.
    const agg = [
      { id: "h", function: "count", operator: "greater_than", value: 1 },
    ];
    await db.query(
      `INSERT INTO _gridlite_views (id, grid_id, name, aggregate_filters) VALUES ('v', 'g', 'x', $1::jsonb)`,
      [JSON.stringify(agg)],
    );
    expect((await loadView(db, "g", "v"))?.config.aggregateFilters).toEqual(
      agg,
    );
    await updateView(db, "g", "v", { name: "y", config: config() });
    expect(
      (await loadView(db, "g", "v"))?.config.aggregateFilters,
    ).toBeUndefined();
  });

  it("creates svelte-gridlite-kit's column state table (#13)", async () => {
    const db = await memoryDb();
    await runViewMigrations(db);
    expect(await columns(db, "_gridlite_column_state")).toEqual([
      "column_name",
      "grid_id",
      "label",
      "position",
      "view_id",
      "visible",
      "width",
    ]);
  });

  it("adds label to a column state table from the kit's migration 1 (#13)", async () => {
    const db = await memoryDb();
    await db.exec(`
      CREATE TABLE _gridlite_column_state (
        grid_id TEXT NOT NULL,
        view_id TEXT NOT NULL DEFAULT '__default__',
        column_name TEXT NOT NULL,
        visible BOOLEAN DEFAULT true,
        width INTEGER,
        position INTEGER,
        PRIMARY KEY (grid_id, view_id, column_name)
      );
      INSERT INTO _gridlite_column_state (grid_id, column_name, width)
        VALUES ('g', 'a', 80);
    `);
    await runViewMigrations(db);
    expect(await columns(db, "_gridlite_column_state")).toContain("label");
    const kept = await db.query(`SELECT * FROM _gridlite_column_state`);
    expect(kept.rows).toHaveLength(1);
  });
});
