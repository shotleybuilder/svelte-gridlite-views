# Session profile: svelte-gridlite-views

Read by the shared `/sertantai:session-start` and `/sertantai:session-close`, and by the shared agents `sertantai:*` (devkit plugin `sertantai`, master in `~/Desktop/sertantai-hub/devkit/`).

## Sessions
- Dir: `.claude/sessions/YYYY-MM-DD-<slug>.md`; format and types: `.claude/sessions/README.md`.
- Index: `scripts/maintenance/session_index.py --check` (validate); `scripts/maintenance/session_index.py` (rebuild `sessions.db`, gitignored). A copy of the hub's master: never edit it here.
- Roadmap: `.claude/versions/vX.Y.md` (exactly one `status: active`).
- No GlitchTip project: skip the error-tracking step.

## Scope
Name the components (`src/lib/components/`), the store (`src/lib/stores/view-store.ts`), the db modules (`src/lib/db/`), the public exports (`src/lib/index.ts`, `src/lib/types.ts`) and the demo routes that are in; what is out; and the impact on consumers: the npm API, the shared PGLite tables `_gridlite_views` / `_gridlite_view_groups` (svelte-gridlite-kit's pglite adapter migrates `_gridlite_views` too: `~/svelte-gridlite-kit/packages/pglite/src/migrations.ts`), and the apps that use the package (sertantai-compliance).

## Agents
The shared agents from the plugin: `sertantai:summariser` (Haiku) and `sertantai:clerk` (Sonnet, large paperwork only, never commits) can be planned freely. `sertantai:code-reviewer`, `sertantai:plan-reviewer` and `sertantai:debugger` (Fable), and `sertantai:design-auditor` (Sonnet), only when Jason asks. Record each call in the doc's "Agent use" table.

## Stack
Read by the plugin's agents.
- A Svelte 5 component library packaged with `@sveltejs/package` (npm `@shotleybuilder/svelte-gridlite-views`), the companion to `@shotleybuilder/svelte-gridlite-kit` (`~/svelte-gridlite-kit`).
- Saved views and view groups persisted in PGLite tables, with live queries feeding a Svelte store; components `ViewSelector`, `ViewSidebar`, `SaveViewModal`.
- A SvelteKit demo app in `src/routes/` (not published).
- Commands: `pnpm` from the repo root (pinned by `packageManager`).
- Search: `src/lib/`, `src/routes/`, `docs/`, `.claude/skills/`, `scripts/`.

## Secrets
`.env*` and npm tokens (`~/.npmrc`, `NPM_TOKEN`). The package has no runtime secrets.

## Agent limits
- Never publish to npm or change dist-tags; never edit `~/svelte-gridlite-kit` or the hub.
- Never change the public exports or the stored table shapes without the session's plan naming it (consumers' saved views live in IndexedDB).
- Never interpolate user input into SQL: every value is a parameter.

## Checks
`pnpm check`, `pnpm test:run`, `pnpm lint`, `pnpm package` (svelte-package and publint), `pnpm build`.

## Docs
CLAUDE.md, README.md, CHANGELOG.md, `docs/`, the consumer skills in `.claude/skills/` (they document the public API: change them with it).

## Publish
No deploy: the package goes to npm. `npm version` / `pnpm publish` only on Jason's go, after the CHANGELOG's Unreleased section is dated, from a clean `main` equal to origin with CI green.

## Extras
- Never name tenants or customers in commits, issues or docs.
