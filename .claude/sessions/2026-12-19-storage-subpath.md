---
session: Storage subpath
type: feature
status: active
opened: 2026-12-19
version: "0.4"
plan: .claude/plans/2026-12-19-storage-subpath.md   # approved 2026-12-19
issue: "#14"
---

# Session: Storage subpath (ACTIVE)

## Problem

The root entry re-exports the Svelte components, so plain Node (scripts, servers, vitest without the Svelte plugin) can't import the storages from the package. svelte-gridlite-kit's tests alias `dist/storage/*.js` to get round it. Plan: `.claude/plans/2026-12-19-storage-subpath.md`, approved 2026-12-19.

## Todo

- ✅ Build: `src/lib/storage/index.ts`, the `./storage` export, and the Node check in `pnpm package` (`79d82f3`).
- ✅ Test: the check passes; with `ViewSelector.svelte` exported from the entry it fails (`ERR_UNKNOWN_FILE_EXTENSION`), `pnpm package` exit 1.
- ✅ Docs: README, store-api and recipes skills, CLAUDE.md, CHANGELOG (`154b5ad`).
- ✅ Verify: check, lint, package, build clean; test:run 179/179 on Node 24 (and through the hooks); CI green on `b12bfa8`.
- ⬜ Close: 0.4.1 release steps up to publish; after Jason publishes, message sgk; close #14.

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

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|
