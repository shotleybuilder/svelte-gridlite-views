# Plan: a `./storage` subpath export (#14), 0.4.1

## Context

The package's root entry (`src/lib/index.ts`) re-exports the three Svelte components. As a result, plain Node can't import `pgliteViewStorage` or `localStorageViewStorage` from the package: vitest without the Svelte plugin, scripts and servers all fail, because importing the root pulls in `.svelte` files. svelte-gridlite-kit's HTTP-adapter tests (kit#70) work around this by aliasing to `dist/storage/*.js`, which isn't part of the API. The sgk session raised this on 2026-12-19, and issue #14 is open.

The storage modules (`src/lib/storage/*`, `src/lib/db/*`) import nothing from Svelte at runtime (checked: type-only imports of PGLite, the kit and `svelte/store`). So a component-free entry point works without moving any code.

Outcome: `import { pgliteViewStorage } from "@shotleybuilder/svelte-gridlite-views/storage"` works in plain Node. The root entry is unchanged. Ships as **0.4.1** (Jason, 2026-12-19: additive, so a patch).

## Session

- Doc: `.claude/sessions/2026-12-19-storage-subpath.md`, with type `feature`, version `"0.4"` and issue `"#14"`. It is written after this plan is approved.
- Plan copy: `.claude/plans/2026-12-19-storage-subpath.md`.
- Roadmap: a new row in `.claude/versions/v0.4.md` under Must: #14, **0.4.1**. Also a 0.4.1 entry under Releases and a milestone `0.4.1`.

## Changes

1. **`src/lib/storage/index.ts`** (new): the component-free entry.
   - Values: `pgliteViewStorage` (`./pglite.js`), `localStorageViewStorage` (`./local.js`), `moveViews` (`./move.js`), and `runViewMigrations` (`../db/migrations.js`).
   - Types: `ViewStorage`, `ViewUpdates`, `GroupRecord` and `ColumnStateEntry` (`./types.js`); `MoveResult` (`./move.js`); and `SavedView`, `ViewConfig` and `ViewGroup` (`../types.js`), which a storage's callers and implementers need.
   - A header comment says this entry must never import a component. Nothing else moves: the root `index.ts` keeps its exports.
2. **`package.json`** `exports`: add
   `"./storage": { "types": "./dist/storage/index.d.ts", "default": "./dist/storage/index.js" }`.
   It needs no `svelte` condition, because there are no components behind it.
3. **`scripts/development/check-node-entry.mjs`** (new): runs in plain Node, with no Vite and no Svelte plugin.
   - Imports `@shotleybuilder/svelte-gridlite-views/storage` by package self-reference, so the `exports` map is tested too.
   - Checks the four functions are there.
   - Runs a smoke round trip with `localStorageViewStorage`: it installs a minimal `globalThis.localStorage` stub, runs `init`, `insertView`, `loadViews`, `saveColumnState` and `loadColumnState`.
   - Does the same with `pgliteViewStorage` over `PGlite.create({ extensions: { live } })` in memory: `init`, `insertView`, `loadView`, and `saveColumnState` / `loadColumnState`.
   - Exits non-zero on any failure.
4. **`package` script:** `svelte-kit sync && svelte-package && publint && node scripts/development/check-node-entry.mjs`. CI's `pnpm package` step and the pre-push hook then both run it, with no change to the CI workflow.

## Docs

- **README:** in the Storage section, the `./storage` import for Node, servers and tests.
- **`.claude/skills/store-api/SKILL.md`** (ViewStorage section) and **`recipes/SKILL.md`** (Your Own Storage): the subpath.
- **CLAUDE.md:** the Key Files entry for `src/lib/storage/index.ts`, with the rule that it must stay component-free and that the check enforces it.
- **CHANGELOG:** `## [Unreleased]` → Added, with #14.

## Verification

- `pnpm package` is clean, with publint happy about the new export, and the Node check passes.
- Red first: temporarily add `export { default as X } from "../components/ViewSelector.svelte"` to `storage/index.ts`, and the check fails. Then remove it.
- `pnpm check`, `pnpm test:run` (all 179 on Node 24), `pnpm lint` and `pnpm build` are clean. CI is green after the push.

## Pass rule

1. The Node check passes, and it fails when a component is imported into the entry.
2. All checks and tests pass locally and in CI.
3. The docs and CHANGELOG describe `./storage`.

## Close

- Commit through the hooks (installed now) and push. Then the 0.4.1 release steps up to publish: date the CHANGELOG, `pnpm version 0.4.1 --no-git-tag-version`, the release commit, annotated tag `v0.4.1`, push. Jason publishes.
- After publishing, message sgk that it can import from `/storage` and drop its `dist/storage` alias. That kit change is the kit session's. Then close the session and #14.

## Out of scope

- Splitting the root entry, or moving the store (`initViewStore`, which needs `window`) into `./storage`.
- Changes to the kit repo.
