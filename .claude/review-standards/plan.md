# Plan Standard

For an implementation plan, or a session's Todo plus its build notes, before building starts. Adapted from the hub's plan standard for this library.

Session docs grow as the work goes. So check a session's Todo as a whole only for scope and order. Hold each item to the full standard before that item is built: its design notes, its files and its done check must exist by then. Items not yet reached that are only named are not findings.

## Rule

A plan passes if a fresh Claude session that has never seen the conversation could carry it out and get it right first time. It should not have to guess, ask or make a design choice of its own.

## The zero-decision rule

The plan fails if the builder has to choose anything that shapes the result. That includes:

- a public export, a type in `src/lib/types.ts`, a function signature or the shape of an event's detail;
- a stored table shape, a column, an index or a migration step on `_gridlite_views` or `_gridlite_view_groups`;
- where a rule is enforced (component, store or db layer), and the error a caller sees when it breaks;
- how an edge case is handled: concurrency, a failed init, another grid's id, a table that svelte-gridlite-kit created;
- what is in scope.

Each such choice is either made in the plan or listed as an open question for Jason **before** building.

## Steps

- The work is split into steps. Each leaves `pnpm check` and `pnpm test:run` passing (the pre-commit hook runs both over the whole tree).
- Each step names the files it creates or changes.
- The steps follow the agreed order. None is dropped or merged without saying so.

## Tests and checks

- Named test cases: the normal case and the edge cases, including the negative ones:
  - another grid's id;
  - a limit reached;
  - a duplicate name;
  - concurrent calls;
  - a failed init;
  - a table that svelte-gridlite-kit's migrations created.
- The layer each is tested at: a unit test (in-memory PGLite, `src/lib/**/*.test.ts`) or a component test (jsdom, `*.svelte.test.ts`).
- How each step is shown to work: which tests, and for UI changes, a check in the demo (`pnpm dev`) with the expected result.

## Runs, data and consumers

- Every run that writes is listed with what it writes: a push, a tag, an npm publish, a GitHub issue or comment. Each is marked "ask Jason first".
- Any change to the public API, the stored tables or the peer ranges names its consumers:
  - the npm version it ships in and its CHANGELOG entry;
  - svelte-gridlite-kit's pglite adapter, which shares `_gridlite_views`;
  - the consuming app.
- Saved views already in consumers' IndexedDB must still load after the change.

## Also flag

- A step whose done-state can't be checked.
- Work outside the plan's scope that should be its own session.
