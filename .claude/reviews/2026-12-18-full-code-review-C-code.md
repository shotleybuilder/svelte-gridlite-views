# Review: full code review, chunk C (public API contract), code standard

- Date: 2026-12-18
- Reviewer: `sertantai:code-reviewer` (Fable)
- Target: files at HEAD `b8341cc`: `.claude/skills/*/SKILL.md`, `README.md`, `CLAUDE.md`, against `src/lib/index.ts`, `src/lib/types.ts`, `package.json`; `src/routes/demo/+page.svelte` as a consumer
- Report as returned (paths shortened to repo-relative):

### Exported db functions take no grid — Blocker
- Where: `src/lib/index.ts:17-32`; `README.md:113-124`; `.claude/skills/recipes/SKILL.md:219-223`
- Finding: `loadView(db, id)`, `deleteView(db, id)`, `renameGroup`, `deleteGroup`, `reorderGroups`, `moveViewToGroup` are exported and documented, and their signatures have no `gridId` (`src/lib/db/views.ts:95,173`, `groups.ts:56-106`). With the kit's `PRIMARY KEY (grid_id, id)`, `deleteView(db, "v1")` deletes `v1` in every grid. The SQL is already recorded (baseline session, Finding 1, parked); the unrecorded part is that the fix changes six documented public signatures. The set is also arbitrary: `updateView`, `nameExists`, `updateGroupIcon` are not exported, and exported `saveView`/`createGroup` skip the 50/20 limits and length checks.
- Fix: Decide the surface in the session plan: drop the db exports (breaking, CHANGELOG) or add `gridId` to each; update README and Recipes with it.

### CLAUDE.md examples contradict the API — Major
- Where: `CLAUDE.md:167`, `:173`
- Finding: Line 167 uses `e.detail.config`; the event detail is `{ view }` (`ViewSelector.svelte:78`), so `applyConfig(undefined)`. Line 173 calls `actions.update($activeViewId, newConfig)`; `update` takes `{ config }`. A bare `ViewConfig` has no `name/description/config/originalQuery`, so `updateView` returns at `views.ts:162` writing nothing, then `view-store.ts:145` clears `activeViewModified`: the edit is lost and the UI shows it saved.
- Fix: `e.detail.view.config`; `update(id, { config: newConfig })`.

### Timestamp and row types are wrong at runtime — Major
- Where: `src/lib/types.ts:62-64, 78-91, 102-103, 113-114`; `.claude/skills/view-crud/SKILL.md:175-177`
- Finding: `lastUsed`, `createdAt`, `updatedAt` are typed `string // ISO timestamp`. The columns are `TIMESTAMP`; PGLite 0.5.17 parses OID 1114 with `new Date(e)` and `rowToView` passes it through (`views.ts:47-49`), so consumers get `Date` objects: `view.lastUsed.slice(0, 10)` type-checks and throws. Exported `ViewRow` types JSONB columns as `string`, but PGLite returns parsed values (hence the `typeof === "string"` branches at `views.ts:21-41`). No test asserts the type; `src/tests/fake-store.ts:7` feeds components ISO strings the real store never produces.
- Fix: Convert in `rowToView`/`rowToGroup` (`.toISOString()`) or type as `Date`; type `ViewRow` JSONB fields as parsed; add a unit test.

### Docs promise behaviour the code lacks — Major
- Where: `.claude/skills/store-api/SKILL.md:243-248, 89`; `view-crud/SKILL.md:83`; `recipes/SKILL.md:225`; `README.md:115`
- Finding: (a) Store API lists view limit 50, name 100, description 500 and name uniqueness as "Enforced"; `actions.save` (`view-store.ts:122-126`) checks nothing and `_gridlite_views` has no unique constraint (`migrations.ts:21-40`), so a 51st or duplicate-named `save` succeeds; only `SaveViewModal` checks. (b) "Column state cascades (ON DELETE CASCADE)": no cascade exists here, and the kit's `_gridlite_column_state` has no FK. (c) "Direct SQL calls won't trigger the live query callbacks": false; `actions.save` is itself a plain `saveView` call that relies on the live query.
- Fix: Enforce in the store (Validation section) or reword; delete the cascade and live-query claims.

### Peer ranges untrue — Major
- Where: `package.json:62-65`; `CLAUDE.md:124`
- Finding: `svelte ^4 || ^5` and `pglite >=0.2.0` (no upper bound), while CLAUDE.md states the components need Svelte 5 and only PGLite 0.5 is tested (installed: 5.61.1, 0.5.17). Nothing verifies the rest of either range. Recorded as parked.
- Fix: Narrow to what is tested, with an upper bound on PGLite.

### Setup snippets disagree and teach `as any` — Major
- Where: `README.md:31-32`; `quick-start/SKILL.md:54-57`; `recipes/SKILL.md:82-83`; `src/routes/demo/+page.svelte:172-175`; `CLAUDE.md:154`
- Finding: `new PGlite({ extensions: { live } })` is typed `PGlite`, not `PGliteWithLive`; only `PGlite.create` returns the extension type. README's `lang="ts"` Quick Start passes it uncast (not compiled here; the skills and demo cast `db as any` for this call). Only CLAUDE.md uses `PGlite.create`.
- Fix: Use `await PGlite.create(...)` everywhere and drop the casts.

### Doc drift — Nit
- Where: `README.md:7, 71, 92, 171-176`; `CLAUDE.md:135`
- Finding: README says v0.2.0 (package is 0.2.1), uses `npm` commands (pnpm is pinned), the Guides line omits ViewSidebar, and the props table omits `storageKey` and `searchPlaceholder`. CLAUDE.md says "11 view actions"; `ViewActions` has 12. Store API does not say `waitForReady` resolves after a failed init.
- Fix: Align with `package.json` and `types.ts`.
