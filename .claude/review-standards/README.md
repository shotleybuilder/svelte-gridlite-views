# Review Standards

The written standards a reviewer checks svelte-gridlite-views against. Each standard covers one area, and a reviewer uses one standard per run. That keeps findings focused and comparable between runs. The pattern is the fleet's (sertantai-hub `.claude/review-standards/`); the content is this library's.

| Standard | Used by | Use on | The one rule that fails it |
|---|---|---|---|
| [code](code.md) | `sertantai:code-reviewer` | A diff before it is committed, or a set of files at HEAD | Code that can touch another grid's views or groups, lose or corrupt saved views consumers already hold, or put input into SQL other than as a parameter |
| [plan](plan.md) | `sertantai:plan-reviewer` | A plan or session Todo before building | Leaves a design choice to whoever builds it |

Reviews run **only when Jason directs one**.

## Saving

The main session saves each report to `.claude/reviews/<YYYY-MM-DD>-<slug>-<standard>.md` (or `-<chunk>-<standard>.md` for a review split into chunks). A re-run adds `-r2`, `-r3` to the name. Never overwrite a report.

## Output format

The output format and the severities (Blocker, Major, Nit) are fleet-wide, and live in the reviewer agents (devkit plugin `sertantai`). A review reports only findings; a pass is `PASS — no findings` and nothing else.

## Triage

The main session answers each finding with **Take** (fix it) or **Contest** (evidence the finding is wrong: a file, a test or a dated decision). Jason decides any Contest he disagrees with. The answers go in the session doc. Each standard gets one re-review after the fixes. Anything still open after that is written down as an accepted trade-off.
