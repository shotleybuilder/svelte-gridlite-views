---
session: Full code review
type: review
status: active
opened: 2026-12-18
version: "0.3"
plan: ~/.claude/plans/mossy-prancing-lobster-of-9bb97bb9-b276-4199-9868-6d6c03784a97.md   # approved 2026-12-18
depends_on:
  - 2026-12-18-devkit-tooling-baseline
---

# Session: Full code review (ACTIVE)

## Problem

sgv 0.2.1 has never been reviewed as a whole, and it is about to take the #6 storage refactor. svelte-gridlite-kit's review shaped its road to 1.0; this does the same for sgv, so #6, the 0.2.2 compatibility patch and #5 are planned against what the review finds. The S0 baseline gives it tests to work against. Plan: `~/.claude/plans/mossy-prancing-lobster-of-9bb97bb9-b276-4199-9868-6d6c03784a97.md`, approved 2026-12-18.

## Todo

- ⬜ Read: write `.claude/review-standards/code.md` + `README.md` (the sgv standard above); commit them
- ⬜ Review: chunk A, data layer: `db/*`, `stores/view-store.ts`, `types.ts`, `index.ts` and their tests (`sertantai:code-reviewer`)
- ⬜ Review: chunk B, components: `components/*.svelte` and their component tests (`sertantai:code-reviewer`)
- ⬜ Review: chunk C, the API contract: skills docs, README and CLAUDE.md against `index.ts`/`types.ts`, and the demo as a consumer (`sertantai:code-reviewer`)
- ⬜ Triage: reviewer findings plus S0 Findings 3 and 5 into the Findings table (Take/Contest, destination); stop for Jason on Contests and API or table changes
- ⬜ Triage: Takes as GitHub issues grouped into pending session docs; add Takes to the kit-compat patch where they belong (issues: Jason's go)
- ⬜ Track: reshape `.claude/versions/v0.3.md` into releases (0.2.2 R1, 0.3.0 with #6 and #5, 1.0 criteria), with GitHub milestones (Jason's go)
- ⬜ Close: `/sertantai:session-close`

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

## Findings

| # | Sev | Where | Finding | Triage | Fix |
|---|---|---|---|---|---|

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|
