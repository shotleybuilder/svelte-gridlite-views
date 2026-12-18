# Sessions

One file per unit of work: `.claude/sessions/YYYY-MM-DD-<slug>.md`. The slug is a name, never a code. The date is the day the session opened.

The process is the fleet's (sertantai-hub `devkit/`, plugin `sertantai`): open with `/sertantai:session-start` (plan mode first; the doc is written only after Jason approves the plan), close with `/sertantai:session-close`. This repo's values are in `.claude/session-profile.md`. Adapted from sertantai-hub's `.claude/sessions/README.md` (2026-12-18).

## Index and validation

- `scripts/maintenance/session_index.py` builds `sessions.db` (gitignored) from every doc's frontmatter; `--check` validates, and the pre-commit hook runs it when a session doc is staged. It is a copy of the fleet master `devkit/sessions/session_index.py`: change the master, then copy it. Settings: `scripts/maintenance/session-index.conf`.
- Quote YAML values that contain `: `, a leading backtick or a leading quote. Items of `artifacts`, `depends_on` and `enables` are strings.
- At close, the plan is copied into `.claude/plans/<name>.md` and `plan:` points at the copy.

## Legacy sessions

The docs dated 2026-03-13 and 2026-03-14 use the earlier issue-tied format (no frontmatter, `- [ ]` todos, `**Started**`, a link to the GitHub issue). They are kept as they are. Sessions from 2026-12-18 on follow this README.

## Session types

| Type | Use for | Phases (each todo sits under one) |
|---|---|---|
| `review` | Code review of one chunk or flow | Read · Review · Triage · Fix · Verify · Close |
| `bugfix` | One bug or one class of bug | Reproduce · Find · Fix · Verify · Close |
| `feature` | New behaviour or a refactor | Build · Test · Verify in dev · Close |
| `ops` | Tooling, CI, dependencies, a release or publish | Prepare · Run · Smoke-test · Close |
| `meta` | The umbrella for a version: its todos are the child sessions | Track · Close |

**Verify** names the environment it reaches:

- `test`: `pnpm test:run` (unit tests on in-memory PGLite; component tests in jsdom).
- `dev`: the demo app (`pnpm dev`) in a browser.
- `npm`: reached only in an `ops` session, with Jason's go.

## The doc at creation (from the approved plan)

```markdown
---
session: <Title>
type: review | bugfix | feature | ops | meta
status: active          # active | pending | suspended | closed
opened: YYYY-MM-DD
version: "X.Y"          # the version line it serves (.claude/versions/vX.Y.md), quoted
plan: ~/.claude/plans/<name>.md   # approved YYYY-MM-DD
issue: <#N>             # optional
---

# Session: <Title> (ACTIVE)

## Problem

1–3 sentences. Plan: `~/.claude/plans/<name>.md`, approved YYYY-MM-DD.

## Todo

- ⬜ <Phase>: <item, as approved>   (at most 8)

## Pass rule (fixed)

1. <checkable condition>

**The stop:** <when to go back to Jason>

## Scope

- **In:** …
- **Out:** …
- **Consumers:** <the npm API, the shared PGLite tables, svelte-gridlite-kit, apps — or "none">

## Dependencies

- ✅ / ⬜ <prerequisite>

## Parking list

## Findings

| # | Sev | Where | Finding | Triage | Fix |
|---|---|---|---|---|---|

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|
```

- **Findings:** `Sev` is Blocker, Major or Nit; `Triage` is Take, Contest or Parked; `Fix` is the commit and test, or the reason it was left. Log each when found.
- **Parking list:** new work found mid-session, with where it belongs. Never onto the Todo.
- **Decisions:** a `## Decision N: <question>` section with options, a recommendation and Jason's dated answer.
- **Changing the pass rule, scope or todos** means a new plan, approved again.

## On close

The frontmatter gains `status: closed`, `closed`, `outcome` (success | partial | failed | deferred), `summary`, and optionally `decisions`, `lessons`, `artifacts`, `enables`. The heading becomes `(CLOSED)`, open todos become `⏸️ (deferred — reason)`, and a `## Outcome` gives the pass rule line by line.
