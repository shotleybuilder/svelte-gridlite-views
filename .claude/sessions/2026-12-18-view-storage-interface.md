---
session: View storage interface
type: feature
status: closed
opened: 2026-12-18
closed: 2026-12-18
outcome: success
summary: >-
  The view store runs over a ViewStorage interface (views, groups, optional column
  state, keyed by grid id; the caller makes ids and timestamps). pgliteViewStorage keeps
  today's tables; localStorageViewStorage keeps one versioned JSON document per grid;
  moveViews copies views between storages for apps leaving PGLite. The raw db exports
  are gone, initViewStore(db) is deprecated, and the PGLite peer is optional. A shared
  contract suite pins the rules on three storages.
decisions:
  - what: "Column-state methods are optional; pgliteViewStorage has none"
    why: "PGLite grids keep column state in the kit's own _gridlite_column_state"
    result: "localStorage and custom storages implement them; sgv never touches the kit's table"
  - what: "The caller makes ids and timestamps; insertView stores the record as given (isDefault false)"
    why: "So moveViews keeps ids, usage and times, and kit#70 can store a preset under its own id"
    result: "insertView/insertGroup in SQL write the given columns; saveView/createGroup became wrappers"
  - what: "moveViews skips known ids, merges same-name groups, numbers same-name views, keeps to's default"
    why: "Rows from before 0.3 may share names, and a re-run must be safe"
    result: "S10; errors are reported per grid"
  - what: "No upsert in ViewStorage; aggregateFilters stays with kit#70"
    why: "The kit can compose loadView + updateView/insertView; ViewConfig has no field for it"
    result: "Noted for the comment on kit#70"
lessons:
  - A refresh superseded by a later one must still wait for it, or the write that started it returns with a stale cache.
  - Run each store test over every storage; T14 caught the refresh race only on PGLite, where watch fires too.
version: "0.3"
plan: .claude/plans/2026-12-18-view-storage-interface.md   # approved 2026-12-18 (r2, after plan review); also ~/.claude/plans/mossy-prancing-lobster-of-9bb97bb9-b276-4199-9868-6d6c03784a97.md
issue: "#6"
---

# Session: View storage interface (CLOSED)

## Problem

`initViewStore(db, gridId)` ties saved views and groups to PGLite. The consuming app is moving its big grids to the kit's HTTP adapter (kit#70), and kit#70's 0.1.0 waits for a `ViewStorage` to keep views and column state. Plan: `.claude/plans/2026-12-18-view-storage-interface.md`, approved 2026-12-18.

## Todo

- ✅ Build: the contract and a reference storage. Files: `storage/types.ts`, `storage/rules.ts`, `src/tests/memory-storage.ts`, `src/tests/storage-contract.ts`, and a `memory-storage.test.ts` running the contract (S1–S5, S12).
- ✅ Build: the PGLite storage. Files: `db/views.ts` (`insertView`, with `saveView` as a wrapper), `db/groups.ts` (`insertGroup`, `createGroup` as a wrapper, the not-found checks), `db/rows.ts` (`ViewRow` and `ViewGroupRow` move here, re-exported from `types.ts` until todo 6), `storage/pglite.ts` and `pglite.test.ts` (the contract plus S7). The store still calls the wrappers, so `check` stays green.
- ✅ Build: the local storage. Files: `storage/local.ts` and `local.test.ts` (the contract plus S6).
- ✅ Build: the store over `ViewStorage`. Files: `stores/view-store.ts`, `view-store.test.ts` and `src/tests/helpers.ts` (S8, S9).
- ✅ Build: the move helper and the sidebar over local. Files: `storage/move.ts`, `move.test.ts` (S10) and `components.svelte.test.ts` (S11).
- ✅ Build: exports, peer, demo and docs. Files: `index.ts`, `types.ts` (the row types out), `package.json`, `demo/+page.svelte`, and the docs in Design 7.
- ✅ Verify: the five checks, the pass-rule searches and the demo pass (both storages, plus a reload).
- ✅ Close: the push, and comments on #6 and kit#70 (the interface, and the upsert and `aggregateFilters` notes), each on Jason's go. (closed 2026-12-18; the push and comments await Jason's go)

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

## Verify (todo 7), 2026-12-18

- `pnpm check`: 0 errors, 0 warnings.
- `pnpm test:run`: 135 passed, in 10 files (from 98 before this session):
  - the contract on memory, PGLite and localStorage;
  - the store over both storages;
  - S6, S7 and S9–S11.
- `pnpm lint`: Prettier clean, ESLint 0 problems.
- `pnpm package` (publint "All good!") and `pnpm build`: pass.
- **Searches:**
  - `index.ts` exports none of the removed names;
  - `PGliteWithLive` in `src/lib/stores` appears only for the overload (its import, detection and signatures);
  - the only new `${…}` in `db/*.ts` are error messages, not SQL;
  - `files` doesn't include `src/tests`;
  - nothing in `src/lib` imports PGLite at runtime.
- **Not run:** the demo pass in `pnpm dev` (`/demo` and `/demo?storage=local`, then reload) needs a browser. It is left to Jason.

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

## Outcome

**Success.** Commits, on the opening commit `b55a69d`:
- `b6d0fa5` the interface, the rules and the contract;
- `3f27398` PGLite;
- `0d9359e` localStorage;
- `ee69a5e` the store;
- `c8b8e2f` `moveViews` and the sidebar over localStorage;
- `39ce9a2` the exports, the peer, the demo and the docs.

Nothing is pushed: 15 commits are ahead of origin, 8 from #12 and 7 from this session.

**The pass rule:**

1. **PASS.** S1–S12 pass. The earlier store tests pass over both storages. The db tests pass, except one assertion that changed on purpose: a rename or icon change from another grid now throws, as the plan states.
2. **PASS.**
   - `pnpm check`: 0 warnings.
   - `pnpm test:run`: 135 passed.
   - `pnpm lint`: 0 problems.
   - `pnpm package` and `pnpm build`: pass.
3. **PASS.** The searches (Verify).
4. **PASS.** The SQL changes are only Design 2's: the inserts' given columns, the group guard and the `affectedRows` checks. The CHANGELOG entries are in, and the index check is clean.

**The stop:** not reached. No table shape changed, there's no kit dependency, and the consuming app's calls (`runViewMigrations(db)`, then `initViewStore(db, …)`) still work, with a deprecation warning.

**Findings:**
- **Fixed:** 1 (the refresh race), 4 (the components skill's wording) and 5 (two extra type exports).
- **Documented:** 2 (the default's `updatedAt` after a move).
- **Parked:** 3 (the `.d.ts` files need PGLite types under `skipLibCheck: false`), until 0.4.0 drops the overload.

**Open:** the demo pass (Verify) is left to Jason.

**Docs:** README, CLAUDE.md, CHANGELOG, the skills (quick-start, store-api, view-crud, recipes, and two lines in components) and a superseded note in `docs/architecture-plan.md`. Other repos:
- **The kit (kit#70):** it can now implement its persistence over `ViewStorage`, which is the kit's own work. The comment on kit#70 (Jason's go) gives the interface and two notes: there's no upsert (compose `loadView` with `updateView` or `insertView`), and `aggregateFilters` has no field in `ViewConfig`.
- **The consuming app:** unaffected until it moves storage, in its own session, with `moveViews`.

**Knowledge:** none. No fleet knowledge note covers this package's storage.

**Changelog:** `[Unreleased]` entries under Added, Changed, Deprecated and Removed (#6). The roadmap row #6 is ✅.

**Next:**
- Jason's go to push `main` (15 commits), and for comments on #6 and kit#70;
- then #5 (the theme tokens), then the 0.3.0 release (the CHANGELOG dated; Jason publishes).
