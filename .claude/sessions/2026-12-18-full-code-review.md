---
session: Full code review
type: review
status: pending
opened: 2026-12-18
version: "0.3"
depends_on:
  - 2026-12-18-devkit-tooling-baseline
---

# Session: Full code review (PENDING)

## Problem

sgv 0.2.1 has never been reviewed as a whole, and it is about to take the #6 storage refactor. svelte-gridlite-kit's 2026-12-09 review found 17 issues and shaped its road to 1.0; this does the same for sgv, so #6 is designed against what the review finds. The S0 baseline gives it tests to work against.

## Todo (draft, set in plan mode)

- ⬜ Read: `src/lib` (store, db, components, types, exports), the skills docs, the demo
- ⬜ Review: Fable 5.2 code review (`sertantai:code-reviewer`, Jason's go), against svelte-gridlite-kit 1.0's contract and the shared tables
- ⬜ Triage: S0's parked Findings 3 and 5 (lint and a11y debt, Tailwind in the markup) alongside the review's
- ⬜ Triage: findings as GitHub issues (Jason's go), grouped into pending sessions
- ⬜ Track: reshape `.claude/versions/v0.3.md` into releases (R1 patch, 0.3.0 with #6, #5, 1.0 criteria), with milestones
- ⬜ Close

## Dependencies

- ✅ S0 baseline (`2026-12-18-devkit-tooling-baseline`)
