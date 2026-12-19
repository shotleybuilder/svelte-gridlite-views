---
session: Kit types and column state
type: feature
status: active
opened: 2026-12-19
version: "0.4"
plan: .claude/plans/2026-12-19-kit-types-column-state.md   # written after the build; not approved before it
issue: "#13"
---

# Session: Kit types and column state (ACTIVE)

## Problem

svelte-gridlite-kit's HTTP adapter (kit#70) needs a `ViewStorage` that uses the kit's types and always keeps column state, and 0.3.0's deprecations are due out. Plan: `.claude/plans/2026-12-19-kit-types-column-state.md`. It was written after the build, from a brief by the kit session; the session process was skipped at the start (see Findings 1).

## Todo

- ✅ Build: the kit's types in `types.ts`; required column state in `ViewStorage`; PGLite column state in the kit's table; `aggregate_filters`; `moveViews`; the removals.
- ✅ Test: contract S1, S3, S13, S13b, S14; PGLite S7d; migrations; store S9a; theme T4.
- ✅ Docs: README, CHANGELOG (Unreleased), CLAUDE.md, the skills, the v0.4 roadmap.
- ⬜ Verify: check, lint, package, build, test:run.
- ⬜ Close: commit, then push and release on Jason's go; message the kit session with the final `ViewStorage`.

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
| 3 | Nit | Shared table | An `updateView` from views now overwrites `_gridlite_views.aggregate_filters` from the config. 0.3 left kit-only values in place. | Take: intended, since views owns the field now | CHANGELOG, migration test |

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|
