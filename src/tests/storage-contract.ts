/**
 * The ViewStorage contract (#6): the cases every storage must pass.
 * Each storage's test file calls `storageContract` with a factory for a
 * fresh, initialised storage. Not part of the package.
 */

import { describe, it, expect, beforeEach } from "vitest";
import type { SavedView } from "../lib/types.js";
import type {
  ColumnStateEntry,
  GroupRecord,
  ViewStorage,
} from "../lib/storage/types.js";
import { config } from "./helpers.js";

const T0 = "2026-01-02T03:04:05.678Z";
const T1 = "2026-02-03T04:05:06.789Z";
const T2 = "2026-03-04T05:06:07.890Z";

let seq = 0;

/** A full view record, as the store builds one. */
export function viewRecord(overrides: Partial<SavedView> = {}): SavedView {
  seq += 1;
  return {
    id: `view-${seq}`,
    gridId: "g",
    name: `View ${seq}`,
    config: config(),
    isDefault: false,
    usageCount: 0,
    lastUsed: T0,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

/** A group record, as the store builds one. */
export function groupRecord(overrides: Partial<GroupRecord> = {}): GroupRecord {
  seq += 1;
  return {
    id: `group-${seq}`,
    gridId: "g",
    name: `Group ${seq}`,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

const columns: ColumnStateEntry[] = [
  { name: "a", visible: true, width: 120, position: 0, label: null },
  { name: "b", visible: false, width: null, position: 1, label: "Bee" },
];

/** True when `iso` is later than `than` (a fresh "now" is later than T0). */
const isAfter = (iso: string, than: string) =>
  new Date(iso).getTime() > new Date(than).getTime();

export function storageContract(
  name: string,
  make: () => Promise<ViewStorage>,
  timeout?: number,
): void {
  describe(`ViewStorage contract: ${name}`, { timeout }, () => {
    let s: ViewStorage;

    beforeEach(async () => {
      s = await make();
    });

    async function fill(gridId: string, n: number): Promise<void> {
      for (let i = 0; i < n; i++) {
        await s.insertView(gridId, viewRecord({ gridId, name: `fill ${i}` }));
      }
    }

    it("S1 insertView round-trips every field; loadViews sorts by name", async () => {
      const group = await s.insertGroup("g", groupRecord({ name: "G" }));
      const full = viewRecord({
        name: "b full",
        groupId: group.id,
        description: "Described",
        originalQuery: "SELECT 1",
        config: config({
          filters: [
            { id: "f", field: "x", operator: "equals", value: 1 },
            {
              id: "fg",
              logic: "and",
              children: [
                { id: "f2", field: "y", operator: "in", value: ["p", "q"] },
              ],
            },
          ],
          filterLogic: "or",
          sorting: [{ column: "x", direction: "desc" }],
          grouping: [{ column: "y" }],
          aggregateFilters: [
            {
              id: "h",
              function: "count",
              operator: "greater_than",
              value: 2,
            },
          ],
          columnVisibility: { z: false },
          columnOrder: ["x", "y"],
          columnWidths: { x: 99 },
          pageSize: 25,
        }),
        isDefault: true,
        usageCount: 7,
        lastUsed: T1,
        createdAt: T0,
        updatedAt: T2,
      });
      const bare = viewRecord({ name: "a bare" });

      const stored = await s.insertView("g", full);
      await s.insertView("g", bare);

      const expected = { ...full, isDefault: false };
      expect(stored).toEqual(expected);
      expect(await s.loadView("g", full.id)).toEqual(expected);
      const loadedBare = await s.loadView("g", bare.id);
      expect(loadedBare).toEqual(bare);
      expect(loadedBare?.description).toBeUndefined();
      expect(loadedBare?.originalQuery).toBeUndefined();
      expect(loadedBare?.groupId).toBeUndefined();
      expect((await s.loadViews("g")).map((v) => v.name)).toEqual([
        "a bare",
        "b full",
      ]);
      expect(await s.loadView("g", "missing")).toBeNull();
      expect(await s.loadDefaultView("g")).toBeNull();
    });

    it("S2 refuses the limit, duplicate names, unknown groups and unknown ids", async () => {
      await s.insertView("g", viewRecord({ name: "Taken" }));
      await expect(
        s.insertView("g", viewRecord({ name: "Taken" })),
      ).rejects.toThrow('A view named "Taken" already exists');
      await expect(
        s.insertView("g", viewRecord({ groupId: "no-such-group" })),
      ).rejects.toThrow("Group not found in this grid");

      const other = await s.insertView("g", viewRecord({ name: "Other" }));
      await expect(
        s.updateView("g", other.id, { name: "Taken" }),
      ).rejects.toThrow('A view named "Taken" already exists');
      await s.updateView("g", other.id, { name: "Other" });
      await expect(s.updateView("g", "missing", { name: "x" })).rejects.toThrow(
        "View not found in this grid",
      );
      await expect(s.setDefaultView("g", "missing")).rejects.toThrow(
        "View not found in this grid",
      );

      await fill("g", 48);
      await expect(s.insertView("g", viewRecord())).rejects.toThrow(
        "View limit reached (50 views per grid)",
      );
      expect(await s.loadViews("g")).toHaveLength(50);
    });

    it("S2b updateView changes the given fields and the update time", async () => {
      const v = await s.insertView("g", viewRecord({ name: "Old" }));
      await s.updateView("g", v.id, {
        name: "New",
        description: "  ",
        config: config({ pageSize: 10 }),
        originalQuery: "SELECT 2",
      });
      const got = await s.loadView("g", v.id);
      expect(got).toMatchObject({
        name: "New",
        config: config({ pageSize: 10 }),
        originalQuery: "SELECT 2",
        createdAt: T0,
      });
      expect(got?.description).toBeUndefined();
      expect(isAfter(got!.updatedAt, T0)).toBe(true);
    });

    it("S3 one default per grid; deleting it leaves none; unknown deletes and touches do nothing", async () => {
      const a = await s.insertView("g", viewRecord({ name: "a" }));
      const b = await s.insertView("g", viewRecord({ name: "b" }));
      await s.setDefaultView("g", a.id);
      await s.setDefaultView("g", b.id);
      const views = await s.loadViews("g");
      expect(views.filter((v) => v.isDefault).map((v) => v.id)).toEqual([b.id]);
      expect((await s.loadDefaultView("g"))?.id).toBe(b.id);

      await s.saveColumnState("g", columns, b.id);
      await s.saveColumnState("g", columns);
      await s.saveColumnState("h", columns, b.id);
      await s.deleteView("g", b.id);
      expect(await s.loadDefaultView("g")).toBeNull();
      expect(await s.loadView("g", b.id)).toBeNull();
      expect(await s.loadColumnState("g", b.id)).toEqual([]);
      // Only that view's state goes: not the grid's, not another grid's.
      expect(await s.loadColumnState("g")).toEqual(columns);
      expect(await s.loadColumnState("h", b.id)).toEqual(columns);

      await s.deleteView("g", "missing");
      await s.touchView("g", "missing");
      expect(await s.loadViews("g")).toHaveLength(1);
    });

    it("S4 groups: order, limits, names, unknown ids, reorder, delete, move", async () => {
      const g1 = await s.insertGroup(
        "g",
        groupRecord({ name: "One", icon: "★" }),
      );
      const g2 = await s.insertGroup("g", groupRecord({ name: "Two" }));
      expect(g1).toMatchObject({
        name: "One",
        icon: "★",
        sortOrder: 0,
        createdAt: T0,
      });
      expect(g2.sortOrder).toBe(1);
      expect(g2.icon).toBeUndefined();

      await expect(
        s.insertGroup("g", groupRecord({ name: "One" })),
      ).rejects.toThrow('A group named "One" already exists');
      await expect(s.renameGroup("g", g2.id, "One")).rejects.toThrow(
        'A group named "One" already exists',
      );
      await expect(s.renameGroup("g", "missing", "x")).rejects.toThrow(
        "Group not found in this grid",
      );
      await expect(s.updateGroupIcon("g", "missing", "x")).rejects.toThrow(
        "Group not found in this grid",
      );

      await s.renameGroup("g", g2.id, "Second");
      await s.updateGroupIcon("g", g1.id, null);
      await s.reorderGroups("g", [g2.id, "missing", g1.id]);
      const groups = await s.loadGroups("g");
      expect(groups.map((g) => [g.name, g.sortOrder])).toEqual([
        ["Second", 0],
        ["One", 2],
      ]);
      expect(groups[1].icon).toBeUndefined();

      const v = await s.insertView("g", viewRecord({ groupId: g1.id }));
      await s.moveViewToGroup("g", v.id, g2.id);
      expect((await s.loadView("g", v.id))?.groupId).toBe(g2.id);
      await expect(s.moveViewToGroup("g", v.id, "missing")).rejects.toThrow(
        "View or group not found in this grid",
      );
      await expect(s.moveViewToGroup("g", "missing", null)).rejects.toThrow(
        "View or group not found in this grid",
      );
      await s.deleteGroup("g", g2.id);
      await s.deleteGroup("g", "missing");
      expect((await s.loadView("g", v.id))?.groupId).toBeUndefined();
      expect(await s.loadGroups("g")).toHaveLength(1);
      await s.moveViewToGroup("g", v.id, g1.id);
      await s.moveViewToGroup("g", v.id, null);
      expect((await s.loadView("g", v.id))?.groupId).toBeUndefined();

      for (let i = 0; i < 19; i++) {
        await s.insertGroup("g", groupRecord({ name: `fill ${i}` }));
      }
      await expect(s.insertGroup("g", groupRecord())).rejects.toThrow(
        "Group limit reached (20 groups per grid)",
      );
    });

    it("S5 touchView bumps usage and times; no method reaches another grid", async () => {
      const v = await s.insertView("g", viewRecord({ usageCount: 2 }));
      await s.touchView("g", v.id);
      const touched = await s.loadView("g", v.id);
      expect(touched?.usageCount).toBe(3);
      expect(isAfter(touched!.lastUsed, T0)).toBe(true);
      expect(isAfter(touched!.updatedAt, T0)).toBe(true);

      const group = await s.insertGroup("g", groupRecord({ name: "G" }));
      // The same names in grid "h" are fine.
      await s.insertView("h", viewRecord({ gridId: "h", name: v.name }));
      await s.insertGroup("h", groupRecord({ gridId: "h", name: "G" }));

      await s.touchView("h", v.id);
      await s.deleteView("h", v.id);
      await s.deleteGroup("h", group.id);
      await expect(s.setDefaultView("h", v.id)).rejects.toThrow();
      await expect(s.updateView("h", v.id, { name: "x" })).rejects.toThrow();
      await expect(s.renameGroup("h", group.id, "x")).rejects.toThrow();
      await expect(s.moveViewToGroup("h", v.id, null)).rejects.toThrow();
      await expect(s.moveViewToGroup("g", v.id, "h-only")).rejects.toThrow();
      await s.reorderGroups("h", [group.id]);

      expect(await s.loadView("g", v.id)).toMatchObject({ usageCount: 3 });
      expect(await s.loadView("h", v.id)).toBeNull();
      expect(await s.loadGroups("g")).toEqual([group]);
      expect((await s.loadViews("h")).map((x) => x.gridId)).toEqual(["h"]);
      expect((await s.loadGroups("h")).map((x) => x.gridId)).toEqual(["h"]);
    });

    it("S12 ten concurrent inserts at 45 views leave 50; five are refused", async () => {
      await fill("g", 45);
      const results = await Promise.allSettled(
        Array.from({ length: 10 }, (_, i) =>
          s.insertView("g", viewRecord({ name: `race ${i}` })),
        ),
      );
      const refused = results.filter((r) => r.status === "rejected");
      expect(refused).toHaveLength(5);
      for (const r of refused) {
        expect((r as PromiseRejectedResult).reason.message).toBe(
          "View limit reached (50 views per grid)",
        );
      }
      expect(await s.loadViews("g")).toHaveLength(50);
    });

    it("S13 column state round-trips per grid and per view; a save replaces", async () => {
      expect(await s.loadColumnState("g")).toEqual([]);
      await s.saveColumnState("g", columns);
      await s.saveColumnState("g", [columns[0]], "v1");
      expect(await s.loadColumnState("g")).toEqual(columns);
      expect(await s.loadColumnState("g", "v1")).toEqual([columns[0]]);
      expect(await s.loadColumnState("h")).toEqual([]);

      await s.saveColumnState("g", [columns[1]]);
      expect(await s.loadColumnState("g")).toEqual([columns[1]]);
      await s.saveColumnState("g", [], "v1");
      expect(await s.loadColumnState("g", "v1")).toEqual([]);
    });

    it("S13b column state reads sorted by position (nulls last), then name; one entry per name", async () => {
      const col = (name: string, position: number | null) => ({
        name,
        visible: true,
        width: null,
        position,
        label: null,
      });
      await s.saveColumnState("g", [
        col("z", null),
        col("b", 1),
        col("a", null),
        col("c", 0),
        { ...col("b", 2), visible: false },
      ]);
      expect(await s.loadColumnState("g")).toEqual([
        col("c", 0),
        { ...col("b", 2), visible: false },
        col("a", null),
        col("z", null),
      ]);
    });

    it("S14 no aggregate filters read back as absent", async () => {
      const v = await s.insertView(
        "g",
        viewRecord({ config: config({ aggregateFilters: [] }) }),
      );
      expect((await s.loadView("g", v.id))?.config).not.toHaveProperty(
        "aggregateFilters",
      );
      const agg = [
        {
          id: "h",
          function: "sum" as const,
          column: "n",
          operator: "less_than" as const,
          value: 10,
        },
      ];
      await s.updateView("g", v.id, {
        config: config({ aggregateFilters: agg }),
      });
      expect((await s.loadView("g", v.id))?.config.aggregateFilters).toEqual(
        agg,
      );
      await s.updateView("g", v.id, { config: config() });
      expect((await s.loadView("g", v.id))?.config).not.toHaveProperty(
        "aggregateFilters",
      );
    });
  });
}
