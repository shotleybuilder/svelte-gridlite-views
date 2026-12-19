---
session: Kit types and column state
type: feature
status: closed
opened: 2026-12-19
closed: 2026-12-19
outcome: success
summary: >-
  0.4.0 published (latest). ViewConfig uses svelte-gridlite-kit's own types
  (FilterNode[], aggregateFilters), with the kit as a required peer. Column state
  is required on ViewStorage, and pgliteViewStorage keeps it in the kit's
  _gridlite_column_state. initViewStore(db) and the 0.2 sidebar variables are
  removed. The final ViewStorage and the differences from the brief were sent to
  the kit session for kit#70.
decisions:
  - what: "Kit peer ^0.14.0 || ^1.0.0-rc.1, required"
    why: "Both export ./types and ./adapter with every type used; the .d.ts files import the kit"
    result: "Type-only imports; no runtime import of the kit"
  - what: "PGLite column state in the kit's _gridlite_column_state"
    why: "A grid and its views over one database see one state"
    result: "The kit's shape and '__default__' convention; sort and dedupe pinned for every storage"
lessons:
  - Read the brief against the last plan's decisions before building, and open the session first; this one started without a plan.
  - When keeping copies of another package's types, compare them with the source in review; the drift here was found only by the consumer.
  - pnpm publish refuses a dirty tree; a stray uncommitted doc needs --no-git-checks or a stash.
version: "0.4"
plan: .claude/plans/2026-12-19-kit-types-column-state.md   # written after the build; not approved before it
issue: "#13"
---

# Session: Kit types and column state (CLOSED)

## Problem

svelte-gridlite-kit's HTTP adapter (kit#70) needs a `ViewStorage` that uses the kit's types and always keeps column state, and 0.3.0's deprecations are due out. Plan: `.claude/plans/2026-12-19-kit-types-column-state.md`. It was written after the build, from a brief by the kit session; the session process was skipped at the start (see Findings 1).

## Todo

- ✅ Build: the kit's types in `types.ts`; required column state in `ViewStorage`; PGLite column state in the kit's table; `aggregate_filters`; `moveViews`; the removals.
- ✅ Test: contract S1, S3, S13, S13b, S14; PGLite S7d; migrations; store S9a; theme T4.
- ✅ Docs: README, CHANGELOG (Unreleased), CLAUDE.md, the skills, the v0.4 roadmap.
- ✅ Verify: check, lint, package, build clean locally; test:run 151/151 locally (component file needs Node ≥22), and the full suite green in CI (Node 24) on `5c4b20f`…`d1c70a0` and `c448d7f`.
- ✅ Close: pushed; v0.4.0 tagged; Jason published 0.4.0 (latest); the kit session messaged with the final `ViewStorage` and the differences from its brief; #13 closed.

## Pass rule (fixed)

1. `pnpm check`, `pnpm lint`, `pnpm package` and `pnpm build` are clean. `pnpm test:run` passes: every test green, with the component file's load failure on Node 20 the only error.
2. The docs describe 0.4.0.
3. Publishing stays with Jason.

**The stop:** a test or check that can't be made green without changing the decided design.

## Scope

- **In:** `src/lib/types.ts`, `src/lib/index.ts`, `src/lib/storage/` (types, rules, pglite, move), `src/lib/db/` (migrations, views, rows, columns), `src/lib/stores/view-store.ts`, `ViewSidebar.svelte` (styles only), the demo's filter typing, the tests and docs.
- **Out:** ViewSelector, SaveViewModal; kit code; publishing.
- **Consumers:** the npm API (breaking); the shared tables `_gridlite_column_state` and `_gridlite_views.aggregate_filters`; kit#70.

## Dependencies

- ✅ 0.3.0 on npm.
- ✅ The kit's types at `./types` and `./adapter`, in 0.14.0 and 1.0.0-rc.1.

## Parking list

- #11 and #12 are delivered in 0.3.0 but still open on GitHub.

## Findings

| # | Sev | Where | Finding | Triage | Fix |
|---|---|---|---|---|---|
| 1 | Major | Process | Work began from a peer session's brief, without a plan, a plan review or this doc. Jason flagged it; the plan was written after the build, for review. | Take | This doc and the plan |
| 2 | Major | 0.3 plan | The 0.3 plan and its review didn't compare views' type copies with core, so `ViewConfig.filters` was flat `FilterCondition[]` with `operator: string`, while core has nested `FilterNode[]` with an operator union. Types only; stored data was fine. | Take | `types.ts` on the kit's types |
| 4 | Major (found after close) | Migrations | On a database from views 0.0.1/0.1.0, whose own `_gridlite_column_state` has no `grid_id` (#3, March), `init` fails (`column "grid_id" does not exist`, reproduced on 0.4.1). The plan didn't check the table's history. | Parked: docs only (Jason, 2026-12-19). The only known users (sertantai-compliance from 0.2.1; sertantai-legal, whose `initSchema` drops that table) are unaffected | CHANGELOG [0.4.0] Known issue; Store API guide |
| 3 | Nit | Shared table | An `updateView` from views now overwrites `_gridlite_views.aggregate_filters` from the config. 0.3 left kit-only values in place. | Take: intended, since views owns the field now | CHANGELOG, migration test |

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|

## Outcome

1. ✅ Local `pnpm check`, `lint`, `package` and `build` clean. Local `test:run`: 151/151, with the component file's Node 20 load failure the only error. CI (Node 24) green with every test, the component tests included.
2. ✅ README, CHANGELOG ([0.4.0] - 2026-12-19), CLAUDE.md and the skills describe 0.4.0.
3. ✅ Jason published 0.4.0; npm `latest` is 0.4.0.
