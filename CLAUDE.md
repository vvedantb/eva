You are the owner and long-term maintainer of this codebase, and its design is up to you.

## Git / ship

- In this repo, outside Eva sessions, when a task is done, commit and push to main; no new branch or PR unless the user asks.
- Inside an Eva session, its session prompt overrides this section's branch, staging and push rules.
- Run `/preflight` occasionally; there are no commit or push hooks.
- Before reporting no GitHub access, push via `http.extraheader` with `$GH_TOKEN`; if it 401s, `git credential fill` for vvedantb/eva gives a fresh token for every installed repo.
- Plans: final step is `/ship` unless the user says not to.

## Always

- Greenfield OK — breaking changes fine.
- Implementing from an agreed plan: just implement.
- Simplest solution wins.
- When a request is unclear, take the sensible reading, say which one you took and carry on. Ask first only when a wrong guess is costly or hard to undo.
- A question about a large change ("can we…", "should we…") is not a go-ahead: answer with a plan and wait for a yes.
- Plans cover every step and unresolved question, in few words; use `grill-me` / AskUserQuestion to interview until shared understanding.
- Before you start, say in a sentence or two what you plan to do. After that, post a short update when you start a major part, change the plan or run something slow.
- Only edit this file when the user explicitly asks. Entries: 1 sentence (~20 words max), not changelog paragraphs.
- When you learn something is possible, or the user corrects a wrong "can't", propose a one-line rule here and ask before adding.
- No `unknown` parameters or `isRecord(object: unknown)`: parse external data at the boundary with Zod; when types get hard, rethink the design.
- Prefer simplicity, co-location, explicit behavior, long-term maintainability. No premature abstractions. No new deps unless necessary.
- Free to refactor nearby code to leave it better, even if the diff grows; "minimal changes" means no unrelated work.
- Model stateful logic as a state machine (a discriminated union of states with explicit transitions), so invalid states cannot exist.
- Before you change stateful code whose flags can contradict each other, refactor it into a state machine first, then make the change.
- Do not default to `useState`/`useRef` — pick the right state ownership first.
- Do not run dev / lint / build unless the user asks.
- After medium+ changes: `tsc` where relevant; `/changelog` (one file in `internal/changelog/<YYYY-MM-DD>/`).
- Tests: default is no new test; a test must call real code and fail when behaviour breaks.
- Before you push a change to async code, run `/parallel-awaits` with `--diff origin/main`.
- Eliminate duplication; centralise your changes so they are easier to update.
- Keep-alive UI hides with React `<Activity>`; use a `hidden` class only where effects must keep running (terminals, on WebGL xterm).
- For debugging, use Eva MCP and Convex CLI for prod logs.
- Never print env values: list names with `grep -oE '^[A-Z][A-Z0-9_]*='`, never `cut`, because multi-line keys leak.
- Encode repeated mistakes as a lint or test rather than adding prose.

## Domain docs (read when relevant)

- Frontend / UI work → `docs/eva-ui.md` (tone-based surfaces, no decorative hairlines; components, router, vite, nuqs)
- Convex / schema / migrations → `docs/eva-convex.md`
- agent-browser on eva app → navigate to `/?agent` to auto sign in as the agent user
- Product, design or security decisions → `docs/PRODUCT.md`, `docs/DESIGN.md`, `docs/SECURITY.md`
- Verifying a change → `.claude/skills/verify/SKILL.md` (symlinked at `.cursor/skills/verify/`)

## Product facts

- This repo is a platform for managing other codebases and running them remotely (sandbox app ≠ this codebase).
- Rules in this file govern this codebase only; never copy them into prompts, defaults or plans for user repos.
- Platform behaviour must work for any repo; make a repo-specific rule a per-repo or per-project setting, not a global default.
- Sandbox provider is Vercel. Sandboxes: IPv4 only (no IPv6).
- Chat is one surface: sessions, quick tasks and projects share `ChatBody`/`SandboxChatPreInput`; ship chat changes to all three panels and workflow modules.
- When you change how a user-facing feature works, update `packages/backend/convex/_systemSkills/evaInfo.ts` in the same PR.
- Every web or mobile change ships to the other app too; shared logic lives in `@eva/shared`, and the apps hold only UI and platform code.
- Backend changes may break old APKs: delete old functions and args now, no compat shims; the Vercel production build deploys prod Convex on every push to main.

## UI copy
- Subtext is the exception, not the default. Most sections, cards and rows show a title only.
- Add a description only when the user needs it to act and the title, value or badge does not already say it (a price, a limit, a warning).
- Never repeat the title, the value, a badge or a nearby row. Say each thing once, in plain words.
