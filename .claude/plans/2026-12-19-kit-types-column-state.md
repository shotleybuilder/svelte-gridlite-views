# Plan: kit types, column state in PGLite, 0.3 deprecations removed (#13)

**Written after the build, not approved before it.** The work began on 2026-12-19 from a brief by the svelte-gridlite-kit session, with no plan. Jason asked to continue with the docs. This file records what was decided and built, for review.

## Why

kit#70's HTTP adapter implements core's `QueryAdapter` persistence by delegating to a `ViewStorage`. Two gaps in 0.3.0 block that:

1. views' local copies of the filter, sort and group types had drifted from core. Core has `FilterNode[]` (nested groups) and `aggregateFilters`.
2. Column state was optional, and `pgliteViewStorage` had none.

0.3.0 also scheduled two removals for 0.4.0.

How this relates to the 0.3 plan (`2026-12-18-view-storage-interface`): that plan deliberately made column state optional, kept it out of PGLite and avoided a kit import, and it left `aggregateFilters` to kit#70. kit#70 now needs those decisions changed. The type drift (flat `FilterCondition[]` against core's `FilterNode[]`) was not caught in that plan or its review.

## Decisions (Jason, 2026-12-19)

| # | Question | Answer |
|---|---|---|
| 1 | Kit peer range | `^0.14.0 \|\| ^1.0.0-rc.1` (both export `./types` and `./adapter` with every type used; checked) |
| 2 | Required or optional peer | Required: the published `.d.ts` files import it |
| 3 | Where PGLite keeps column state | The kit's `_gridlite_column_state`, same shape and conventions, so the kit and the views share one state |

## Design

- `src/lib/types.ts`: type-only imports from `@shotleybuilder/svelte-gridlite-kit/types`, re-exported. `ViewConfig.filters: FilterNode[]`; `aggregateFilters?: AggregateFilter[]`.
- `src/lib/storage/types.ts`: `ColumnStateEntry` from the kit's `/adapter`. `loadColumnState` and `saveColumnState` are required. Load sorts by position (nulls last), then name, which is the kit's `ORDER BY`. Save replaces, keeping one entry per name (the kit upserts).
- `src/lib/db/migrations.ts`: `CREATE TABLE IF NOT EXISTS _gridlite_column_state`, with the kit's shape after its migrations 1–2, then `ADD COLUMN IF NOT EXISTS label`, then its index. `_gridlite_views.aggregate_filters JSONB DEFAULT '[]'` is added if missing (the kit's migration 3).
- `src/lib/db/columns.ts`: load and save, as the kit's `packages/pglite/src/views.ts` does them. Save is one transaction, then `syncToFs()`, because PGLite doesn't persist a transaction until a later query (the kit's `durableTransaction`).
- `db/views.ts`: `aggregate_filters` is written on insert and update, and read back only when non-empty. `deleteView` deletes the view and its column state in one statement (a data-modifying CTE).
- `storage/rules.ts` (localStorage and the reference storage): the same sort and dedupe, and an empty `aggregateFilters` stored as absent.
- `moveViews`: always copies column state.
- `initViewStore`: the PGLite overload is removed. A non-storage argument throws a `TypeError` that names `pgliteViewStorage(db)`.
- `ViewSidebar`: the 50 `var(--old, var(--gl-…))` fallbacks become `var(--gl-…)`. `--sidebar-font` stays.

## Consumers

- **npm API:** breaking. The new peer; types (`filters`, `operator`); `ViewStorage` implementations must add column state; the removals.
- **Shared PGLite tables:** `_gridlite_column_state` is now written by both packages. `_gridlite_views.aggregate_filters` is now views' column too: a views update overwrites it from the config. 0.3 kept kit-only values.
- **kit#70:** delegates `loadColumnState`, `saveColumnState` and view persistence to `ViewStorage`.

## Tests

- Contract: S1 has nested filters and aggregate filters. S3 deleting a view removes only that view's column state. S13 column state round-trips and replaces. S13b sort and dedupe. S14 empty aggregate filters read as absent.
- PGLite: S7d reads and writes the kit's rows (`'__default__'`). Migrations: the table is created; a kit migration-1 table gains `label`; kit-stored aggregate filters read back.
- Store: S9a a PGLite instance is refused. Theme: T4 the 0.2 variables are gone.

## Pass rule

1. `pnpm check`, `pnpm lint`, `pnpm package` and `pnpm build` are clean. `pnpm test:run` passes: every test green, with the component file's load failure on Node 20 the only error.
2. The docs (README, CHANGELOG, CLAUDE.md, the five skills) describe 0.4.0.
3. Publishing stays with Jason.
