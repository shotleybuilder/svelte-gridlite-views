import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { runViewMigrations } from "./migrations.js";
import { saveView, loadViews, rowToView } from "./views.js";
import { createGroup } from "./groups.js";
import { memoryDb, config } from "../../tests/helpers.js";
import type { ViewRow } from "../types.js";

// #11 (S1 Finding 7, Decision 3): TIMESTAMP columns hold the UTC wall clock,
// but PGLite parses them as local time. Read them in a zone west of UTC.
// The repo has no Node types; reach process.env through globalThis.
const env = (
  globalThis as unknown as {
    process: { env: Record<string, string | undefined> };
  }
).process.env;
let previousTZ: string | undefined;

beforeAll(() => {
  previousTZ = env.TZ;
  env.TZ = "America/New_York";
  // The zone change took effect in this process (EST is UTC-5 in January)
  expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(300);
});

afterAll(() => {
  if (previousTZ === undefined) delete env.TZ;
  else env.TZ = previousTZ;
});

function expectNowIso(value: unknown) {
  expect(typeof value).toBe("string");
  expect(value as string).toMatch(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
  );
  expect(Math.abs(Date.parse(value as string) - Date.now())).toBeLessThan(5000);
}

describe("timestamps", () => {
  it("T15 are ISO strings at the right instant outside UTC", async () => {
    const db = await memoryDb();
    await runViewMigrations(db);
    const v = await saveView(db, "g", { name: "x", config: config() });
    const [listed] = await loadViews(db, "g");
    const g = await createGroup(db, "g", { name: "G" });
    for (const t of [v.lastUsed, v.createdAt, v.updatedAt]) expectNowIso(t);
    for (const t of [listed.lastUsed, listed.createdAt, listed.updatedAt])
      expectNowIso(t);
    for (const t of [g.createdAt, g.updatedAt]) expectNowIso(t);
  });

  it("T16 fall back to the UTC wall clock without the _utc columns", () => {
    const row = {
      id: "v",
      grid_id: "g",
      group_id: null,
      name: "x",
      description: null,
      filters: [],
      filter_logic: "and",
      sorting: [],
      grouping: [],
      column_visibility: {},
      column_order: [],
      column_widths: {},
      page_size: null,
      original_query: null,
      is_default: false,
      usage_count: 0,
      // what PGLite returns for '2026-12-18 10:00:00': parsed as local time
      last_used: new Date(2026, 11, 18, 10, 0, 0),
      created_at: "2026-12-18 10:00:00",
      updated_at: "2026-12-18 10:00:00",
    } as unknown as ViewRow;
    const view = rowToView(row);
    expect(view.lastUsed).toBe("2026-12-18T10:00:00.000Z");
    expect(view.createdAt).toBe("2026-12-18T10:00:00.000Z");
  });
});
