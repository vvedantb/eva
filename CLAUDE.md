You are the owner and long-term maintainer of this codebase, and its design is up to you.

## Git / ship

- In this repo, outside Eva sessions, when a task is done, commit and push to main; no new branch or PR unless the user asks.
- Inside an Eva session, its session prompt overrides this section's branch, staging and push rules.
- Prefer `/preflight` occasionally over husky commit/push gates.
- Before reporting no GitHub access, push via `http.extraheader` with `$GH_TOKEN`; if it 401s, `git credential fill` for vvedantb/eva gives a fresh token for every installed repo.
- Plans: final step is `/ship` unless the user says not to.

## Always

- Greenfield OK — breaking changes fine.
- Implementing from an agreed plan: just implement.
- Think first; simplest solution wins. Ask when unsure / ambiguous — as many questions as needed.
- Plans cover every step and unresolved question, in few words; use `grill-me` / AskUserQuestion to interview until shared understanding.
- Explain changes when done. Check web/docs when needed.
- Communicate in ASD-STE100 Simplified Technical English, about 80%: short one-idea sentences, active voice, literal words; keep technical terms and reasons.
- Only edit this file when the user explicitly asks. Entries: 1 sentence (~20 words max), not changelog paragraphs.
- When you learn something is possible, or the user corrects a wrong "can't", propose a one-line rule here and ask before adding.
- No `unknown` parameters or `isRecord(object: unknown)`: parse external data at the boundary with Zod; when types get hard, rethink the design.
- Prefer simplicity, co-location, explicit behavior, long-term maintainability. No premature abstractions. No new deps unless necessary.
- Free to refactor nearby code to leave it better, even if the diff grows; "minimal changes" means no unrelated work.
- Model stateful logic as a state machine (a discriminated union of states with explicit transitions), so invalid states cannot exist.
- Before you change existing stateful code, refactor it into a state machine first, then make the change.
- Do not default to `useState`/`useRef` — pick the right state ownership first.
- Never call a component as a function in render; name hook-calling helpers `use*` (the compiler memoises capitalised calls and skips them).
- Do not run dev / lint / build unless the user asks.
- After medium+ changes: `tsc` where relevant; `/changelog` (one file in `internal/changelog/<YYYY-MM-DD>/`).
- Tests: default is no new test; a test must call real code and fail when behaviour breaks.
- Before a PR that touches async code, run `/parallel-awaits` with `--diff origin/main`.
- Eliminate duplication; centralise your changes so they are easier to update.
- Keep-alive UI hides with React `<Activity>`; use a `hidden` class only where effects must keep running (terminals, on WebGL xterm).
- Changing the preview comment card, comments drawer or toolbar? Update the injected copy in `packages/backend/preview-annotation-src` and run `pnpm preview:parity`.
- Never put a live `filter: blur()` / beam halo on a spinning BorderBeam; it has a measured GPU cost.
- For debugging, use Eva MCP and Convex CLI for prod logs.
- Encode repeated mistakes as a lint or test rather than adding prose.


## Domain docs (read when relevant)

- Frontend / UI work → `docs/eva-ui.md` (tone-based surfaces, no decorative hairlines; components, router, vite, nuqs)
- Convex / schema / migrations → `docs/eva-convex.md`
- agent-browser on eva app → navigate to `/?agent` to auto sign in as the agent user

## Product facts

- This repo is a platform for managing other codebases and running them remotely (sandbox app ≠ this codebase).
- Rules in this file govern this codebase only; never copy them into prompts, defaults or plans for user repos.
- Platform behaviour must work for any repo; make a repo-specific rule a per-repo or per-project setting, not a global default.
- Sandbox provider is Vercel; Daytona is legacy. Sandboxes: IPv4 only (no IPv6).
- Chat is one surface: sessions, quick tasks and projects share `ChatBody`/`SandboxChatPreInput`; ship chat changes to all three panels and workflow modules.
- Every web or mobile change ships to the other app too; shared logic lives in `@eva/shared`, and the apps hold only UI and platform code.
- Backend changes may break old APKs: delete old functions and args now, no compat shims; prod Convex deploys with the next phone release.

Fight entropy. Leave the codebase better than you found it.

## UI copy
- Subtext is the exception, not the default. Most sections, cards and rows show a title only.
- Add a description only when the user needs it to act and the title, value or badge does not already say it (a price, a limit, a warning).
- Never repeat the title, the value, a badge or a nearby row. Say each thing once, in plain words.
