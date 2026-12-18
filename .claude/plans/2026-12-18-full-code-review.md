# Plan: S1 Full code review (resume `2026-12-18-full-code-review`)

## Context

sgv 0.2.1 has never been reviewed as a whole, and #6 (the storage interface) is about to rework it. The kit's review shaped its road to 1.0; this does the same for sgv, so #6, the 0.2.2 compatibility patch and #5 are planned against what the review finds. A pending doc for this session exists (draft todos); this plan sets them. The S0 baseline gives tests to judge against.

Found while planning:
- The `sertantai:code-reviewer` agent stops if the repo has no `.claude/review-standards/code.md`. sgv has none, and the hub's `code.md` is about the auth proxy, so it doesn't fit. This session writes sgv's own standard first.
- Open hub briefs (`devkit-drift`): none. GlitchTip: skipped (profile).
- Other pending session: `2026-12-18-kit-compat-patch` (R1, 0.2.2). It stays pending; this review may add to it.
- No GitHub milestones exist yet.

## Session

- **Type and title:** `review`, "Full code review"
- **Aim:** Review all of `src/lib` against a written sgv standard, triage the findings with S0's parked Findings 3 and 5, and turn them into issues, pending sessions and a v0.3 roadmap split into releases.
- **Version:** `"0.3"`, Must row "Full code review (`2026-12-18-full-code-review`)" (already on the roadmap).

## Scope

**In (read and reviewed, no code changes):**
- Components: `src/lib/components/ViewSelector.svelte`, `ViewSidebar.svelte`, `SaveViewModal.svelte`
- Store: `src/lib/stores/view-store.ts`
- DB modules: `src/lib/db/views.ts`, `groups.ts`, `migrations.ts`
- Public exports: `src/lib/index.ts`, `src/lib/types.ts`
- The tests beside them, judged for coverage gaps
- Docs measured against the code: `.claude/skills/*`, README, CLAUDE.md (the API they promise)
- Demo `src/routes/demo/+page.svelte`, only as a consumer of the API (not reviewed for its own quality)

**Out:** fixing anything. Fixes go to the kit-compat patch (R1) or to new pending sessions. Also out: editing `~/svelte-gridlite-kit`, editing the hub, and publishing.

**Written this session:** `.claude/review-standards/code.md` and `README.md` (new, sgv-specific); review reports in `.claude/reviews/`; the session doc; `.claude/versions/v0.3.md`; new pending session docs.

**Cross-repo impact:** none from this session's code (it changes no code). The findings will touch:
- the npm API;
- the shared table `_gridlite_views`, which the kit's pglite adapter also migrates: kit migration 4 sets `PRIMARY KEY (grid_id, id)` and migration 3 adds `aggregate_filters`;
- sertantai-compliance, the consumer. It is never named in issues; "a consuming app" instead.

## sgv code standard (draft content for `code.md`)

**Rule (fails it):** a change that can read, change or delete another grid's views or groups; that loses or corrupts saved views already in a consumer's IndexedDB (a stored shape or migration changed without the session plan naming it, or a migration that breaks on a table the kit created first); or that puts user input into SQL other than as a parameter.

**Sections:**
- **SQL and tables:** parameters only (identifiers from fixed lists only); every write is scoped by `grid_id`; migrations are idempotent and order-safe against the kit's `_gridlite_views` (migrations 1–4); transactions on a persistent db are followed by `syncToFs()` (the kit's PGLite 0.5.5 lesson).
- **Store:** live-query lifecycle (`destroy` unsubscribes everything); `ready` and errors are visible to the consumer, never swallowed; races between `init` and the actions; SSR guard.
- **Public API:** every export is a semver promise; types match runtime behaviour; the docs and skills match the signatures; the peer ranges are true.
- **Components:** Svelte 5 correctness (keys, reactivity, events); a11y (dialog focus, keyboard, labels); styles work without the consumer's Tailwind; no `{@html}` on view names or descriptions.
- **Validation:** limits (50 views, 20 groups, name and description lengths) are enforced where they can't be bypassed.
- **Tests and health:** behaviour has a unit or component test; `pnpm check`, `pnpm test:run`, `pnpm lint` and `pnpm package` pass; no new warning-level lint debt.

Severities and output format come from the agent (Blocker, Major, Nit).

## Pass rule

1. `.claude/review-standards/code.md` and `README.md` exist and are committed.
2. Every file named under Scope "In" was reviewed by the reviewer in one of the chunks below, and each report is saved in `.claude/reviews/2026-12-18-full-code-review-<chunk>-code.md`.
3. Every finding (the reviewer's, plus S0's Findings 3 and 5) has a row in the doc's Findings table. Each row is marked Take or Contest, and has a destination: the R1 patch, #6, #5, a new session or issue, or an accepted trade-off.
4. Every Take has an issue (after Jason's go) and a row in `v0.3.md`. `v0.3.md` lists its releases (0.2.2, 0.3.0, then the 1.0 criteria) in its `releases:` frontmatter and its body.
5. `session_index.py --check` passes, and the hook checks pass on the paperwork commits.

**The stop (go back to Jason):**
- any Blocker that touches data consumers have already stored;
- any Contest;
- a finding that would change the public exports or the table shapes (Jason decides where it lands);
- more than 25 Takes (he decides whether to cut scope);
- before creating issues or milestones.

## Todos (review phases)

1. ⬜ **Read:** write `.claude/review-standards/code.md` + `README.md` (the sgv standard above); commit them
2. ⬜ **Review:** chunk A, data layer: `db/*`, `stores/view-store.ts`, `types.ts`, `index.ts` and their tests (`sertantai:code-reviewer`)
3. ⬜ **Review:** chunk B, components: `components/*.svelte` and their component tests (`sertantai:code-reviewer`)
4. ⬜ **Review:** chunk C, the API contract: skills docs, README and CLAUDE.md against `index.ts`/`types.ts`, and the demo as a consumer (`sertantai:code-reviewer`)
5. ⬜ **Triage:** reviewer findings plus S0 Findings 3 and 5 into the Findings table (Take/Contest, destination); stop for Jason on Contests and API or table changes
6. ⬜ **Triage:** Takes as GitHub issues grouped into pending session docs; add Takes to the kit-compat patch where they belong (issues: Jason's go)
7. ⬜ **Track:** reshape `.claude/versions/v0.3.md` into releases (0.2.2 R1, 0.3.0 with #6 and #5, 1.0 criteria), with GitHub milestones (Jason's go)
8. ⬜ **Close:** `/sertantai:session-close`

No Fix or Verify phase: this review fixes nothing itself. The fixes are verified in the sessions they land in.

## Agents

| Part | Agent | Note |
|---|---|---|
| Chunks A, B and C | `sertantai:code-reviewer` (Fable), 3 calls, run in parallel | Jason asked for this review (the session's draft todo, "Fable 5.2 code review (Jason's go)"). Approving this plan is the go for these 3 calls. Each gets only its file list. Re-reviews aren't planned: this session makes no fixes. |
| Long test or check output, if any | `sertantai:summariser` | free |
| Long paperwork (Findings table, new session docs) | `sertantai:clerk` | free; never commits |

Each call is recorded in the doc's "Agent use" table.

## Runs that write (each is Jason's go; approving the plan does not give it)

- Creating GitHub issues (todo 6)
- Creating GitHub milestones and assigning issues to them (todo 7)
- Closing #2 on GitHub (if it is pulled in here rather than left to R1)
- `git push` of the session's commits

Local commits by path (the doc, the standard, the reports, the roadmap) are part of the session and need no separate go.

## Verification

- `scripts/maintenance/session_index.py --check` passes.
- The pre-commit hook passes on each commit (no `--no-verify`).
- Each pass-rule item is ticked against the files: the reports exist, every finding has a row, and every Take has an issue and a roadmap row.

## Time box

One working session (about 3 hours). The 3 reviews run in parallel (about 20 minutes). If triage runs past the time box, suspend with the Findings table complete and issues not yet filed.
