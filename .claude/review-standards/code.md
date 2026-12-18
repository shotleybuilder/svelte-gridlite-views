# Code Standard

For code in svelte-gridlite-views (`src/lib/`: the db modules, the store, the components and the public exports), whether a diff before it is committed or a set of files at HEAD.

## Rule

Code fails if it can do any of these:

- read, change or delete another grid's views or groups;
- lose or corrupt saved views a consumer already holds in IndexedDB. That includes a stored table shape or a migration changed without the session plan naming it, and a migration that breaks on a `_gridlite_views` table svelte-gridlite-kit created first;
- put user input into SQL other than as a bound parameter.

## SQL and the shared tables

- Every value is a parameter (`$1`, `$2`, …). An identifier (column, table) may be interpolated only from a fixed list in the code, never from input or from a key of an object the caller passes.
- Every query that reads, updates or deletes a view or a group is scoped by `grid_id` as well as `id`. svelte-gridlite-kit's pglite adapter (`~/svelte-gridlite-kit/packages/pglite/src/migrations.ts`) shares `_gridlite_views`: since its migration 4 the key is `PRIMARY KEY (grid_id, id)`, so an id alone is not unique.
- Migrations are idempotent and work in any order against the kit's migrations 1–4: on an empty database, on a table the kit created first, and on a table an older sgv created. A column is added before anything (an index, a query) uses it.
- Columns the kit adds (for example `aggregate_filters`) are kept on update, never overwritten or dropped.
- On a persistent database, a write inside `transaction()` is followed by `db.syncToFs()`: PGLite 0.5.5 skips the sync while its transaction flag is set, so the write reaches IndexedDB only when a later query runs.
- JSONB columns are written and read in one shape, matching `types.ts`.

## Store (`view-store.ts`)

- `destroy()` unsubscribes every live query and listener it started, including ones started after `destroy` was called by a slow init.
- A failed init or migration is visible to the consumer (an error state, a rejected `waitForReady`), never swallowed with `ready` set to true over empty stores.
- Actions called before `ready` wait for it or fail clearly; two actions at once can't break a limit or leave the stores stale.
- `initViewStore` throws on the server (SSR), as CLAUDE.md promises.

## Public API

- Every export in `src/lib/index.ts` is a semver promise: an internal helper that is exported is a finding.
- Types in `types.ts` match what the code does at runtime (optional fields, nullability, the shape of events).
- The consumer docs (`.claude/skills/*`, README, CLAUDE.md) match the signatures and the behaviour.
- The peer dependency ranges in `package.json` are true: the code works across the whole range.

## Components

- Svelte 5 correctness: keyed `{#each}` blocks over data that reorders; no stale state when the `viewStore` prop or the views change; events fire once, with the documented detail.
- Accessibility: dialogs trap and return focus and close on Escape; every control works from the keyboard and has a name; drag-and-drop has a keyboard path; no `autofocus` that steals focus on page load.
- Styling works in an app that doesn't run Tailwind over the package: no reliance on utility classes the consumer must generate.
- No `{@html}` on view or group names, descriptions or any stored text.

## Validation

- The limits (50 views and 20 groups per grid; 100 chars for names; 500 for descriptions; unique group names per grid) are enforced in the store or the db layer, where a component can't bypass them, and hold under concurrent calls.

## Tests

- Behaviour has a unit test (in-memory PGLite) or a component test (jsdom). A shared-table rule above has a test against a table the kit's migrations created.
- `it.fails` pins a known bug only while it is open; a fixed bug flips it to `it`.
- No test is weakened, skipped or deleted without a stated reason.

## Code health

- `pnpm check`, `pnpm test:run`, `pnpm lint` and `pnpm package` (svelte-package and publint) pass.
- No new rule is added to the warning-level list in `eslint.config.js`; that list is the 0.2.1 baseline's debt.
