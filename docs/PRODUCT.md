# Eva product principles

Sources: `README.md` and `CLAUDE.md`, checked on 26 December 2026.

## What Eva is

Eva is an open-source (MIT), self-hosted platform. People use it to plan, build, verify and ship changes to their GitHub repositories with AI agents in cloud sandboxes. There is no managed cloud version.

Each sandbox has the repository cloned, dependencies installed and a running dev server. Agents run commands and tests, drive a browser and open pull requests (PRs) with proof. Work runs remotely and in parallel.

| Layer | Choice |
| --- | --- |
| Web | Vite, TanStack Router, React 19, Tailwind CSS (`apps/web`) |
| Mobile | Expo (`apps/mobile`) |
| Backend | Convex (`packages/backend`) |
| Auth | Clerk |
| Sandboxes | Vercel Sandbox, IPv4 only |
| Agent CLIs | Claude Code, Codex, opencode, Cursor |

## Core workflows

| Stage | Surface | Job |
| --- | --- | --- |
| Plan | Documents | Shared specs that agents read during tasks |
| Plan | Projects | Multi-task work with kanban, timeline, list and table views |
| Build | Sessions | Live sandbox with preview, terminal, files, editor, PR diffs and agent browser |
| Build | Quick Tasks | Self-contained changes run in parallel |
| Build | Designs | Chat-driven interface generation (development only) |
| Verify | Reviews | PR hub with GitHub metadata, diffs and an AI recap |
| Verify | Testing Arena | Gaps between the code and document requirements, ranked by severity |
| Verify | Audits | Configurable review categories on PRs, with fixes |
| Verify | Proof | Screenshots and video of the running app, shipped with the PR |
| Operate | Automations | Scheduled agent runs, report-only or auto-fix |
| Operate | Snapshots | Prebuilt sandbox images for fast start |
| Operate | Skills | Agent skills synced from the repository |
| Operate | Stats | PRs shipped, session funnel, activity and contributors |
| Operate | Inbox | In-app notifications and optional email digests |
| Operate | Teams | Members, roles, environment variables and branding |
| Operate | Monorepos | One workspace for each app |

## Product boundaries

- Eva manages other codebases. The app in a sandbox is not Eva.
- Platform behaviour works for any repository. A repository-specific rule is a repository or project setting, never a global default.
- Rules in this repository's `CLAUDE.md` govern this codebase only. Do not copy them into prompts, defaults or plans for user repositories.
- Chat is one surface. Sessions, quick tasks and projects share `ChatBody` and `SandboxChatPreInput`. Ship chat changes to all three panels and their workflow modules.
- Every web or mobile change ships to the other app too. Shared logic lives in `@eva/shared`; the apps hold interface and platform code.
- When a user-facing feature changes, update `packages/backend/convex/_systemSkills/evaInfo.ts` in the same PR.
- Backend changes may break old APKs. Delete old functions and arguments; add no compatibility shims.
- Every push to `main` deploys production Convex through the Vercel production build.

## Interface principles

- Use plain language.
- Subtext is the exception. Most sections, cards and rows show a title only.
- Add a description only when the user needs it to act, such as a price, a limit or a warning.
- Say each thing once. Do not repeat a title, value, badge or nearby row.

## Read next

| Topic | File |
| --- | --- |
| Design | [`DESIGN.md`](./DESIGN.md) |
| Security | [`SECURITY.md`](./SECURITY.md) |
| Interface conventions | [`eva-ui.md`](./eva-ui.md) |
| Convex, schema and migrations | [`eva-convex.md`](./eva-convex.md) |
| Pull requests | [`pull-requests.md`](./pull-requests.md) |
| Sandbox and snapshot lifecycle | [`sandbox-snapshot-lifecycle.md`](./sandbox-snapshot-lifecycle.md) |
| Sessions across several repositories | [`multi-repo-sessions.md`](./multi-repo-sessions.md) |
| MCP server security | [`mcp-security.md`](./mcp-security.md) |
