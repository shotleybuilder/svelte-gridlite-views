---
session: Full code review
type: review
status: closed
opened: 2026-12-18
version: "0.3"
plan: .claude/plans/2026-12-18-full-code-review.md   # approved 2026-12-18
depends_on:
  - 2026-12-18-devkit-tooling-baseline
closed: 2026-12-18
outcome: success
summary: >
  The first full review of sgv 0.2.1. A new sgv code standard, and three Fable reviews (data layer, components,
  API contract), found 22 findings: 2 Blockers already pinned by S0 (cross-grid SQL, migration order) plus a
  swallowed init failure, limits enforced only in the modal, Date timestamps typed as strings, a destroy leak,
  wrong doc examples, Tailwind-only styling and keyboard gaps. All were taken and filed as #7-#12 in milestones
  0.2.2 and 0.3.0. The v0.3 roadmap now ships as 0.2.2, then 0.3.0 (#11, #12, #6, #5), then 1.0.
decisions:
  - what: "0.2.2 adds a required gridId to the exported raw db functions; 0.3.0 removes the raw db exports"
    why: "The old signatures can delete another grid's views; #6's storage interface replaces direct db access"
    result: "#7 (0.2.2), comment on #6"
  - what: "A failed init rejects waitForReady and leaves ready false in 0.2.2; an error store in 0.3.0"
    why: "Today a failed migration shows as a ready store with no views"
    result: "#8, #11"
  - what: "Timestamps converted to ISO strings in the mappers; the documented type stays"
    why: "It keeps the documented contract and suits #6's localStorage and HTTP storages"
    result: "#11"
  - what: "A store contract session lands before #6, separate from it"
    why: "#6 is planned against behaviour already fixed and pinned by tests"
    result: "2026-12-18-store-contract pending; 2026-12-18-components-correctness pending"
metrics:
  findings: { blocker: 2, major: 17, nit: 3, take: 22, contest: 0 }
  issues_filed: 6
  milestones: 3
  review_tokens: 201000
lessons:
  - title: "The code reviewer needs a repo-specific standard"
    detail: "sertantai:code-reviewer stops without .claude/review-standards/code.md, and the hub's is about its auth proxy. A library's rule is different: grid scoping, stored data and SQL parameters. Write the standard in the review session, before the review runs."
    tag: process
  - title: "Chunk the review by contract, not by file size"
    detail: "A third chunk that only compared the docs with the exports found the wrong CLAUDE.md update example (edits silently lost) and the exported signatures that the SQL fix breaks, which the code chunks missed or only touched."
    tag: review
---

# Session: Full code review (CLOSED)

## Problem

sgv 0.2.1 has never been reviewed as a whole, and it is about to take the #6 storage refactor. svelte-gridlite-kit's review shaped its road to 1.0; this does the same for sgv, so #6, the 0.2.2 compatibility patch and #5 are planned against what the review finds. The S0 baseline gives it tests to work against. Plan: `~/.claude/plans/mossy-prancing-lobster-of-9bb97bb9-b276-4199-9868-6d6c03784a97.md`, approved 2026-12-18.

## Todo

- ✅ Read: write `.claude/review-standards/code.md` + `README.md` (the sgv standard above); commit them
- ✅ Review: chunk A, data layer: `db/*`, `stores/view-store.ts`, `types.ts`, `index.ts` and their tests (`sertantai:code-reviewer`)
- ✅ Review: chunk B, components: `components/*.svelte` and their component tests (`sertantai:code-reviewer`)
- ✅ Review: chunk C, the API contract: skills docs, README and CLAUDE.md against `index.ts`/`types.ts`, and the demo as a consumer (`sertantai:code-reviewer`)
- ✅ Triage: reviewer findings plus S0 Findings 3 and 5 into the Findings table (Take/Contest, destination); stop for Jason on Contests and API or table changes
- ✅ Triage: Takes as GitHub issues grouped into pending session docs; add Takes to the kit-compat patch where they belong (issues: Jason's go)
- ✅ Track: reshape `.claude/versions/v0.3.md` into releases (0.2.2 R1, 0.3.0 with #6 and #5, 1.0 criteria), with GitHub milestones (Jason's go)
- ✅ Close: `/sertantai:session-close`

## Pass rule (fixed)

1. `.claude/review-standards/code.md` and `README.md` exist and are committed.
2. Every file in Scope "In" was reviewed by the reviewer in one of the chunks, and each report is saved in `.claude/reviews/2026-12-18-full-code-review-<chunk>-code.md`.
3. Every finding (the reviewer's, plus S0's Findings 3 and 5) has a row in the Findings table, marked Take or Contest, with a destination: the R1 patch, #6, #5, a new session or issue, or an accepted trade-off.
4. Every Take has an issue (after Jason's go) and a row in `v0.3.md`. `v0.3.md` lists its releases (0.2.2, 0.3.0, then the 1.0 criteria) in its `releases:` frontmatter and its body.
5. `session_index.py --check` passes, and the hook checks pass on the paperwork commits.

**The stop:** go back to Jason on any Blocker that touches data consumers have already stored; on any Contest; on a finding that would change the public exports or the table shapes; at more than 25 Takes; and before creating issues or milestones.

## Scope

- **In (reviewed, no code changes):** components `src/lib/components/ViewSelector.svelte`, `ViewSidebar.svelte`, `SaveViewModal.svelte`; the store `src/lib/stores/view-store.ts`; the db modules `src/lib/db/views.ts`, `groups.ts`, `migrations.ts`; the public exports `src/lib/index.ts`, `src/lib/types.ts`; the tests beside them (judged for gaps); the docs against the code (`.claude/skills/*`, README, CLAUDE.md); the demo `src/routes/demo/+page.svelte` as an API consumer only.
- **Written:** `.claude/review-standards/` (new), `.claude/reviews/`, this doc, `.claude/versions/v0.3.md`, new pending session docs.
- **Out:** fixing anything (fixes go to R1 or new sessions); editing `~/svelte-gridlite-kit` or the hub; publishing.
- **Consumers:** none from this session (no code changes). The findings will touch the npm API, the shared table `_gridlite_views` (kit pglite migrations 3 and 4: `aggregate_filters`, `PRIMARY KEY (grid_id, id)`) and the consuming app (never named in issues).

## Dependencies

- ✅ S0 baseline (`2026-12-18-devkit-tooling-baseline`)

## Parking list

## Decision 1: the raw db exports (Finding 3)

The exported `loadView`, `deleteView`, `saveView`, the group functions and `ViewRow`/`ViewGroupRow` are not grid-scoped and skip validation; fixing Finding 1 changes six documented signatures.

- **A (recommended):** 0.2.2 adds a required `gridId` to the exported functions (a data-loss fix, flagged as breaking in the CHANGELOG); 0.3.0 drops the raw db exports, since #6's storage interface replaces direct db access.
- **B:** drop them in 0.2.2.
- **C:** keep them, grid-scoped, past 0.3.

Answer (Jason, 2026-12-18): A: 0.2.2 adds a required `gridId` to the exported db functions; 0.3.0 drops the raw db exports.

## Decision 2: a failed init (Finding 2, the error half)

Today a failed migration sets `ready` true over empty stores.

- **A (recommended):** 0.2.2 makes `waitForReady` reject and leaves `ready` false; 0.3.0 adds a readable `error` store (an additive export).
- **B:** both in 0.2.2.
- **C:** only reject `waitForReady`, with no store.

Answer (Jason, 2026-12-18): A: 0.2.2 rejects `waitForReady` and leaves `ready` false; 0.3.0 adds a readable `error` store.

## Decision 3: timestamp types (Finding 7)

`lastUsed`, `createdAt` and `updatedAt` are typed ISO strings but arrive as `Date`.

- **A (recommended):** convert to ISO strings in `rowToView`/`rowToGroup`, keeping the documented type; it also suits #6, where localStorage and HTTP storages give strings.
- **B:** retype them as `Date`.

Answer (Jason, 2026-12-18): A: convert to ISO strings in the mappers; the type stays.

## Grouping (Jason, 2026-12-18)

- **R1, 0.2.2** (`2026-12-18-kit-compat-patch`): Findings 1, 2, 16, 18, 19, 20, with Decisions 1 and 2's 0.2.2 halves.
- **Store contract** (new, `2026-12-18-store-contract`, before #6): Findings 4, 5, 6, 7, 8 (store tests), 17, 21, with Decision 3 and Decision 2's `error` store.
- **Components** (new, `2026-12-18-components-correctness`): Findings 9, 11, 12, 13, 14, 15, 22.
- **#5** (theme tokens): Finding 10.
- **#6**: drops the raw db exports (Decision 1, 0.3.0).

Filed 2026-12-18 on Jason's go: #7 (Findings 1, 3), #8 (2), #9 (16, 19, 20), #10 (18) in milestone 0.2.2; #11 (4–8, 17, 21) and #12 (9, 11–15, 22) in milestone 0.3.0; comments on #5 (Finding 10) and #6 (Decision 1). #2 is in 0.2.2, and #5 and #6 are in 0.3.0. Milestone 1.0 is created but empty.

## Findings

| # | Sev | Where | Finding | Triage | Fix |
|---|---|---|---|---|---|
| 1 | Blocker | `db/views.ts`, `db/groups.ts` | Reads, updates and deletes match `WHERE id = $1` with no `grid_id`: under the kit's `(grid_id, id)` key, `deleteView` hits every grid's view of that id; `setDefaultView` given another grid's id leaves that grid with two defaults; `moveViewToGroup` accepts another grid's group. Review A1, C1 (= S0 Finding 1) | Take | R1 (0.2.2) |
| 2 | Blocker | `db/migrations.ts:63-99`, `stores/view-store.ts:113-116` | The `last_used` index is created before the column is added, so migration throws on a kit-created table; init's catch then sets `ready` true, starts no live queries and `waitForReady` resolves: silently empty stores. Review A2 (= S0 Finding 2, plus the swallowed error) | Take | R1: the order; the error half pends Decision 2 |
| 3 | Major | `index.ts:17-32,46-48`, README, recipes skill | The raw db functions and `ViewRow`/`ViewGroupRow` are exported and documented. They bypass validation, aren't grid-scoped, and are an arbitrary subset; fixing #1 changes six documented signatures. Review A7, C1 | Take | Pends Decision 1 (export change) |
| 4 | Major | `view-store.ts:122-160,222-232`; components' rename/duplicate | Limits (50 views, 100/500 chars, name uniqueness) are checked only in `SaveViewModal`: Duplicate makes a 51st view or a 107-char name, rename has no `maxlength` or uniqueness check, `createGroup` counts then inserts (two calls at 19 both pass). Review A3, B1 | Take | New session: store contract |
| 5 | Major | `view-store.ts:67-103,284-289` | `destroy()` during init leaves the 3 live queries subscribed forever. Review A4 | Take | Store contract |
| 6 | Major | `view-store.ts:121-216`, `views.ts:199-206`, `groups.ts:85-95` | Actions don't await init (raw "relation does not exist" before ready); `setDefaultView` (two statements) and `reorderGroups` (a loop) interleave under concurrent calls, e.g. two defaults. Review A5 | Take | Store contract |
| 7 | Major | `types.ts:62-64,78-91,102-114`, `views.ts:47-49` | Timestamps typed `string // ISO` arrive as `Date` (PGLite parses `TIMESTAMP`), so `view.lastUsed.slice()` type-checks and throws; `ViewRow` types parsed JSONB as `string`; the fake store feeds components strings the real store never gives. Review A6, C3 | Take | Store contract; the type pends Decision 3 |
| 8 | Major | `view-store.test.ts`, `groups.test.ts` | No test for failed init, destroy during init, actions before ready, limits, concurrency, cross-grid writes, or `aggregate_filters` kept on update. Review A8 | Take | With #1, #2 (R1) and #4–#7 (store contract) |
| 9 | Major | `SaveViewModal.svelte:32-56,81-86` | No `saving` guard: Ctrl+Enter twice saves two same-named views and fires `save` twice; Escape mid-save closes while the save lands. Review B2 | Take | New session: components |
| 10 | Major | `ViewSelector.svelte`, `SaveViewModal.svelte` | Styled by Tailwind utilities only: without Tailwind the dropdown has no position or background, the modal no overlay, and hover-only actions always show. No doc mentions Tailwind. Review B3 (= S0 Finding 5) | Take | With #5 (theme tokens) |
| 11 | Major | all 3 components | A11y: the modal has no focus trap or return; hover-only actions can't be reached by keyboard; move-to-group and reorder are drag-only; the group header is `role=button` around buttons (Enter on Rename also toggles); the selector's window keydown hijacks Enter; no `aria-expanded`; title-only names. Review B4, plus S0 Finding 3's svelte-check a11y warnings | Take | Components |
| 12 | Major | `ViewSidebar.svelte:18,83,98-100,224-235,302-308` | Storage count goes stale after saves and on a swapped `viewStore`; `createGroup` errors are swallowed to the console; drops on prop-fallback groups reject unhandled; the default `storageKey` is shared, so two grids' sidebars overwrite each other. Review B5 | Take | Components |
| 13 | Major | `ViewSelector.svelte:75-80`, `ViewSidebar.svelte:143-147` | `viewSelected` fires with `undefined` when `load` finds no view (deleted elsewhere); a throw leaves an unhandled rejection. Review B6 | Take | Components |
| 14 | Major | `ViewSelector.svelte:239,331,354` | Unkeyed `{#each}` over lists that reorder, and a positional `selectedIndex`, so the highlight jumps to another view; `{@const _ = selectedIndex = -1}` writes state during render. Review B7, plus S0 Finding 3's missing keys | Take | Components |
| 15 | Major | `src/tests/components.svelte.test.ts`, `fake-store.ts:56` | Five render-level tests; no events, rename, delete, duplicate, errors, close, groups, pinning or drag-and-drop; fake `createGroup` returns `undefined`. Review B8 | Take | Components |
| 16 | Major | `CLAUDE.md:167,173` | `e.detail.config` is `undefined` (detail is `{ view }`); `update(id, newConfig)` writes nothing, then clears `activeViewModified`, so the edit is lost and shown as saved. Review C2, B nit | Take | R1 (docs) |
| 17 | Major | skills store-api, view-crud, recipes; README:115 | Docs say the limits and name uniqueness are "Enforced" (they aren't, #4), claim an `ON DELETE CASCADE` to column state that doesn't exist, and say direct SQL won't trigger live queries (it does). Review C4, A nit | Take | Store contract (docs follow the behaviour) |
| 18 | Major | `package.json:62-65` | Peer ranges `svelte ^4 \|\| ^5`, `pglite >=0.2.0` claim untested versions. Review C5 (already R1's) | Take | R1 |
| 19 | Major | README, quick-start, recipes, demo | `new PGlite({ extensions: { live } })` is typed `PGlite`, not `PGliteWithLive`, so the snippets cast `db as any`; only CLAUDE.md uses `PGlite.create`. Review C6 | Take | R1 (docs) |
| 20 | Nit | README, CLAUDE.md | README says v0.2.0 and `npm`, omits ViewSidebar from Guides and `storageKey`/`searchPlaceholder` from props; CLAUDE.md says 11 view actions (12). Review C7 | Take | R1 (docs) |
| 21 | Nit | `views.ts:177`, store | False cascade comment; `updateView` can't clear a description; `console.log` on every action; `ViewGroup.isCollapsed` never set. Review A nits | Take | Store contract |
| 22 | Nit | components, demo | The rest of S0 Finding 3: unused vars (`confirmDeleteId`, `Writable`, `initPromise`, `PGliteWithLive`), demo `href` without `resolve()`, one `any`; fixed element ids collide with two modals; self-closing `<textarea />`. Review B nits | Take | Components |

## Outcome

**Success.**

1. PASS: `.claude/review-standards/code.md` and `README.md` are committed (`b8341cc`).
2. PASS: every file in Scope "In" was reviewed in chunks A, B and C. The reports are in `.claude/reviews/2026-12-18-full-code-review-{A,B,C}-code.md` (`3ecbc83`).
3. PASS: 22 findings, including S0's Findings 3 and 5 (now 22, 10, 11 and 14). All are Take with a destination; none is contested.
4. PASS, with one difference. Every Take has an issue (#7–#12, with Finding 10 on #5) and a row in `v0.3.md`, and the body lists the releases 0.2.2, 0.3.0 and the 1.0 criteria. `releases:` in the frontmatter stays `[]`: in the fleet format (`devkit/versions/README.md`) it lists tags already cut, so the planned releases went in the body and the milestones instead.
5. PASS: `session_index.py --check` is clean and the hooks passed on each commit. The profile's checks: `check`, `test:run` (25/25), `lint` (0 errors, 16 warnings, the baseline's debt), `package` and `build` all pass.

- Docs: new `.claude/review-standards/`; `.claude/versions/v0.3.md` reshaped. Consumer docs are unchanged here: their errors are #9 (0.2.2) and #11.
- Knowledge: none.
- Changelog: none. No code or package change; the fixes carry their own entries.
- Cross-repo: none. Findings 1 and 2 concern the table shared with svelte-gridlite-kit; the fixes stay in sgv (#7, #8).
- Next: `2026-12-18-kit-compat-patch` (0.2.2: #7–#10, #2), then `2026-12-18-store-contract` (#11), #6, `2026-12-18-components-correctness` (#12) and #5.

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|
| 2026-12-18 | `sertantai:code-reviewer` | Fable | Chunk A, data layer (`.claude/reviews/2026-12-18-full-code-review-A-code.md`) | 55k | 2 Blocker, 6 Major, 4 Nit; verified |
| 2026-12-18 | `sertantai:code-reviewer` | Fable | Chunk B, components (`…-B-code.md`) | 64k | 8 Major, 4 Nit; verified |
| 2026-12-18 | `sertantai:code-reviewer` | Fable | Chunk C, API contract (`…-C-code.md`) | 82k | 1 Blocker, 5 Major, 1 Nit; verified |
