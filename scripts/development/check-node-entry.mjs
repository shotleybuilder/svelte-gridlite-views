// Plain Node, no Vite, no Svelte plugin (#14): the `./storage` entry must
// load and its storages must work. Imports by package self-reference, so
// the `exports` map is checked too. Run after svelte-package (`pnpm package`).

import { PGlite } from "@electric-sql/pglite";
import { live } from "@electric-sql/pglite/live";

const ENTRY = "@shotleybuilder/svelte-gridlite-views/storage";

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

function same(a, b, what) {
  assert(
    JSON.stringify(a) === JSON.stringify(b),
    `${what}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`,
  );
}

const now = new Date().toISOString();
const view = {
  id: "v1",
  gridId: "g",
  name: "Node check",
  config: {
    filters: [],
    filterLogic: "and",
    sorting: [],
    grouping: [],
    columnVisibility: {},
    columnOrder: [],
    columnWidths: {},
  },
  isDefault: false,
  usageCount: 0,
  lastUsed: now,
  createdAt: now,
  updatedAt: now,
};
const columns = [
  { name: "a", visible: true, width: 80, position: 0, label: null },
];

async function roundTrip(name, storage) {
  await storage.init?.();
  await storage.insertView("g", view);
  same(
    (await storage.loadViews("g")).map((v) => v.id),
    ["v1"],
    `${name} views`,
  );
  await storage.saveColumnState("g", columns, "v1");
  same(
    await storage.loadColumnState("g", "v1"),
    columns,
    `${name} column state`,
  );
}

try {
  const mod = await import(ENTRY);
  for (const fn of [
    "pgliteViewStorage",
    "localStorageViewStorage",
    "moveViews",
    "runViewMigrations",
  ]) {
    assert(typeof mod[fn] === "function", `${ENTRY} has no ${fn}`);
  }

  const items = new Map();
  globalThis.localStorage = {
    getItem: (k) => (items.has(k) ? items.get(k) : null),
    setItem: (k, v) => void items.set(k, String(v)),
    removeItem: (k) => void items.delete(k),
  };
  await roundTrip("localStorage", mod.localStorageViewStorage());

  const db = await PGlite.create({ extensions: { live } });
  try {
    await roundTrip("pglite", mod.pgliteViewStorage(db));
  } finally {
    await db.close();
  }

  console.log(`${ENTRY}: loads in plain Node; both storages round-trip`);
} catch (err) {
  console.error(`${ENTRY} check failed in plain Node:`);
  console.error(err);
  process.exit(1);
}
