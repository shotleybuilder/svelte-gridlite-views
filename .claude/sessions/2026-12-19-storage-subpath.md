---
session: Storage subpath
type: feature
status: closed
opened: 2026-12-19
closed: 2026-12-19
outcome: success
summary: >-
  0.4.1 published (latest): a component-free ./storage subpath export, so plain Node
  can import pgliteViewStorage, localStorageViewStorage, moveViews and
  runViewMigrations. pnpm package checks the entry in plain Node by package
  self-reference. Checked from a fresh npm install of 0.4.1; the kit session was
  told it can drop its dist/storage alias.
decisions:
  - what: "Ship as 0.4.1"
    why: "Additive only; the root entry is unchanged"
    result: "Consumers on ^0.4.0 pick it up"
lessons:
  - "pnpm version refuses a dirty tree, and a command chained after it with ';' still runs: chain release steps with && so a refusal stops the tag."
  - The npm registry and npm's local metadata cache can lag a publish by seconds; check with --prefer-online before concluding a version is missing.
version: "0.4"
plan: .claude/plans/2026-12-19-storage-subpath.md   # approved 2026-12-19
issue: "#14"
---

# Session: Storage subpath (CLOSED)

## Problem

The root entry re-exports the Svelte components, so plain Node (scripts, servers, vitest without the Svelte plugin) can't import the storages from the package. svelte-gridlite-kit's tests alias `dist/storage/*.js` to get round it. Plan: `.claude/plans/2026-12-19-storage-subpath.md`, approved 2026-12-19.

## Todo

- ✅ Build: `src/lib/storage/index.ts`, the `./storage` export, and the Node check in `pnpm package` (`79d82f3`).
- ✅ Test: the check passes; with `ViewSelector.svelte` exported from the entry it fails (`ERR_UNKNOWN_FILE_EXTENSION`), `pnpm package` exit 1.
- ✅ Docs: README, store-api and recipes skills, CLAUDE.md, CHANGELOG (`154b5ad`).
- ✅ Verify: check, lint, package, build clean; test:run 179/179 on Node 24 (and through the hooks); CI green on `b12bfa8`.
- ✅ Close: v0.4.1 tagged on `c502024`; Jason published 0.4.1 (latest); checked from a fresh install in plain Node; sgk messaged; #14 closed.

## Pass rule (fixed)

1. The Node check passes, and fails when a component is imported into the entry.
2. All checks and tests pass locally and in CI.
3. The docs and CHANGELOG describe `./storage`.

**The stop:** if the storage modules turn out to need anything from Svelte at runtime.

## Scope

- **In:** `src/lib/storage/index.ts` (new), `package.json` (exports, the `package` script), `scripts/development/check-node-entry.mjs` (new), the docs.
- **Out:** the root entry's exports; moving the store into `./storage`; the kit repo.
- **Consumers:** the npm API gets one new entry point and nothing else changes. kit#70 can drop its alias.

## Dependencies

- ✅ 0.4.0 on npm.

## Parking list

## Findings

| # | Sev | Where | Finding | Triage | Fix |
|---|---|---|---|---|---|
| 1 | Nit | Release | `pnpm version` refused because of the dirty tree (Jason's uncommitted doc), but `git tag` ran after it in a `;` chain and pushed `v0.4.1` on `7f41faa`, where `package.json` was still 0.4.0. | Take | Version set by a direct edit (`c502024`); the tag deleted and pushed again on `c502024` within a minute, before publish |

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|

## Outcome

1. ✅ The Node check passes, and fails when a component is exported from the entry.
2. ✅ check, lint, package and build are clean; test:run 179/179; CI green on `b12bfa8` and `c502024`.
3. ✅ README, the skills, CLAUDE.md and the CHANGELOG ([0.4.1]) describe `./storage`.
