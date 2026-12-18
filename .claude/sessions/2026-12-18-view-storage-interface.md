---
session: View storage interface
type: feature
status: active
opened: 2026-12-18
version: "0.3"
plan: .claude/plans/2026-12-18-view-storage-interface.md   # approved 2026-12-18 (r2, after plan review); also ~/.claude/plans/mossy-prancing-lobster-of-9bb97bb9-b276-4199-9868-6d6c03784a97.md
issue: "#6"
---

# Session: View storage interface (ACTIVE)

## Problem

`initViewStore(db, gridId)` ties saved views and groups to PGLite. The consuming app is moving its big grids to the kit's HTTP adapter (kit#70), and kit#70's 0.1.0 waits for a `ViewStorage` to keep views and column state. Plan: `.claude/plans/2026-12-18-view-storage-interface.md`, approved 2026-12-18.

## Todo

- ✅ Build: the contract and a reference storage. Files: `storage/types.ts`, `storage/rules.ts`, `src/tests/memory-storage.ts`, `src/tests/storage-contract.ts`, and a `memory-storage.test.ts` running the contract (S1–S5, S12).
- ✅ Build: the PGLite storage. Files: `db/views.ts` (`insertView`, with `saveView` as a wrapper), `db/groups.ts` (`insertGroup`, `createGroup` as a wrapper, the not-found checks), `db/rows.ts` (`ViewRow` and `ViewGroupRow` move here, re-exported from `types.ts` until todo 6), `storage/pglite.ts` and `pglite.test.ts` (the contract plus S7). The store still calls the wrappers, so `check` stays green.
- ✅ Build: the local storage. Files: `storage/local.ts` and `local.test.ts` (the contract plus S6).
- ✅ Build: the store over `ViewStorage`. Files: `stores/view-store.ts`, `view-store.test.ts` and `src/tests/helpers.ts` (S8, S9).
- ✅ Build: the move helper and the sidebar over local. Files: `storage/move.ts`, `move.test.ts` (S10) and `components.svelte.test.ts` (S11).
- ✅ Build: exports, peer, demo and docs. Files: `index.ts`, `types.ts` (the row types out), `package.json`, `demo/+page.svelte`, and the docs in Design 7.
- ⬜ Verify: the five checks, the pass-rule searches and the demo pass (both storages, plus a reload).
- ⬜ Close: the push, and comments on #6 and kit#70 (the interface, and the upsert and `aggregateFilters` notes), each on Jason's go.

## Pass rule (fixed)

1. S1–S12 pass. Every earlier test passes, or has moved under a storage with the same assertions.
2. `pnpm check`, `pnpm test:run`, `pnpm lint`, `pnpm package` (publint) and `pnpm build` pass, with 0 warnings.
3. The searches:
   - `index.ts` exports none of the removed names;
   - `grep -rn "PGliteWithLive" src/lib/stores` finds only the overload;
   - `grep -rn "\${" src/lib/db/*.ts` finds no new interpolation;
   - `package.json` `files` doesn't include `src/tests`.
4. The SQL changes are only those the plan's Design 2 lists. The CHANGELOG has the entries, and the index check is clean.

**The stop:**
- a SQL change beyond Design 2's list, or any table shape change;
- the kit's shapes can't be met without a kit dependency;
- the consuming app's calls would break;
- 6 hours pass with todo 5 not done;
- before a push or a comment.

## Scope

- **In:**
  - `src/lib/storage/`: `types.ts`, `rules.ts`, `pglite.ts`, `local.ts` and `move.ts`, with their tests;
  - `src/tests/storage-contract.ts` and `memory-storage.ts`;
  - `db/views.ts` and `db/groups.ts`: the inserts, which take ids and timestamps, and the not-found checks; `db/rows.ts`;
  - `stores/view-store.ts`, over `ViewStorage`, with the deprecated PGLite overload;
  - `index.ts` and `types.ts`: the storage exports added, the raw db exports and row types removed, `runViewMigrations` kept;
  - `package.json`: the PGLite peer becomes optional;
  - the demo toggle;
  - the docs (README, CLAUDE.md, CHANGELOG, the skills `quick-start`, `store-api`, `view-crud` and `recipes`, and the `architecture-plan` note).
- **Out:** table shapes, `_gridlite_column_state`, the components and their skill, kit#70's wiring, an exported conformance suite, #5, publishing.
- **Consumers:**
  - npm 0.3.0 breaks only for imports of the raw db functions or row types;
  - the PGLite overload keeps today's calls;
  - shared tables: no shape change;
  - the consuming app is unaffected now (checked read-only);
  - kit#70 builds on `ViewStorage`.

## Dependencies

- ✅ #11 Store contract (`2026-12-18-store-contract`)
- ✅ #12 Components correctness (`2026-12-18-components-correctness`)
- ⬜ kit#70 consumes this; it doesn't block it

## Parking list

## Findings

| # | Sev | Where | Finding | Triage | Fix |
|---|---|---|---|---|---|
| 1 | Major | `stores/view-store.ts` refresh | A write's own refresh could be overtaken by a watch refresh started just after it; the write then returned before the newer refresh landed, so the cache (`groupNameExists`) was briefly stale. Found by T14 over PGLite. | Take | An overtaken refresh awaits the latest (`ee69a5e`); T14 over PGLite, S9c |
| 2 | Nit | `storage/move.ts` default | The plan says the move keeps timestamps, but setting the default (the only way, `setDefaultView`) gives that one view the move's time as `updatedAt`, as it does on PGLite. A storage method just for this isn't worth it. | Take (documented) | The JSDoc says so; S10a pins it |
| 3 | Nit | `dist/*.d.ts` and the optional peer | `pgliteViewStorage` and the deprecated overload are typed with PGLite's `PGliteWithLive`, so an app without PGLite installed and with `skipLibCheck: false` gets a missing-module type error from the package's `.d.ts`. SvelteKit's default tsconfig sets `skipLibCheck: true`. | Parked: 0.4.0 removes the overload; a structural type for `db` could follow then | — |
| 4 | Nit | Scope: the components skill | The plan put the components skill out, but two lines said groups are "stored in PGLite, auto-synced via live queries", which is no longer true for every storage. | Take (wording only) | Fixed in the docs commit |
| 5 | Nit | Exports | The plan listed `ViewStorage`, `ColumnStateEntry` and `MoveResult`; `ViewUpdates` and `GroupRecord` are exported too, because they appear in `ViewStorage`'s signatures and an app writing its own storage needs them. | Take | `index.ts` |

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|
| 2026-12-18 | sertantai:plan-reviewer | Fable | Plan r1 review | 64k | 4 Blocker, 5 Major, 1 Nit; all taken in r2 |
