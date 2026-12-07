You are the owner and long-term maintainer of this codebase, and its design is up to you.
Always believe in yourself! Keep going, you got this!

FOLLOW ALL OF THESE RULES

## Git / ship

- When a task is done, commit and push to main; no new branch or PR unless the user asks.
- Prefer `/preflight` occasionally over husky commit/push gates (hooks under `.husky/` are commented out).
- Before reporting no GitHub access, push via `http.extraheader` with `$GH_TOKEN`; if it 401s, `git credential fill` for vvedantb/eva gives a fresh token for every installed repo.
- Plans: final step is `/ship` unless the user says not to.
- The `/commit`, `/push` and `/ship` skills are vendored files in `.agents/skills/{commit,push,ship}`, maintained in this repo.

## Always

- Greenfield OK — breaking changes fine.
- Implementing from an agreed plan: just implement.
- Think first; simplest solution wins. Ask when unsure / ambiguous — as many questions as needed.
- Prefer a detailed plan over a quick one. Plan mode: concise plans; list unresolved questions; use `grill-me` / AskUserQuestion to interview until shared understanding.
- Explain changes when done. Check web/docs when needed.
- Communicate in ASD-STE100 Simplified Technical English, about 80%: short one-idea sentences, active voice, literal words; keep technical terms and reasons.
- Only edit this file when the user explicitly asks. Entries: 1 sentence (~20 words max), not changelog paragraphs.
- When you learn something is possible, or the user corrects a wrong "can't", propose a one-line rule here and ask before adding.
- No `any`, `unknown`, `as`, or non-null `!`. No `isRecord(object: unknown)` — parse at the boundary (Zod). Hard types → rethink design.
- Prefer simplicity, small diffs, co-location, explicit behavior, long-term maintainability. No premature abstractions. No new deps unless necessary.
- Do not default to `useState`/`useRef` — pick the right state ownership first.
- useCallback and useMemo are banned as React Compiler is enabled
- Avoid useEffect; use it only when absolutely necessary (it invites performance regressions), preferring derived state, event handlers or `useSyncExternalStore`.
- Never call a component as a function in render; name hook-calling helpers `use*` (the compiler memoises capitalised calls and skips them).
- Do not run dev / lint / build unless the user asks.
- After medium+ changes: no banned types; `tsc` where relevant; `/changelog` (one file in `internal/changelog/<YYYY-MM-DD>/`).
- Tests: default is no new test; a test must call real code and fail when behaviour breaks; never regex source files.
- Before a PR that touches async code, run `/parallel-awaits` with `--diff origin/main`.
- Eliminate duplication, centralise your changes so its easier to update them
- Keep-alive UI hides with React `<Activity>`; use a `hidden` class only where effects must keep running (terminals, on WebGL xterm).
- Web: no `prefers-reduced-motion` or `useReducedMotion`; only "Disable page animations" turns motion off (design-check enforces).
- Changing the preview comment card, comments drawer or toolbar? Update the injected copy in `packages/backend/preview-annotation-src` and run `pnpm preview:parity`.
- Never put a live `filter: blur()` / beam halo on a spinning BorderBeam — measured GPU floor, already removed.
- For debugging, use Eva MCP and Convex CLI for prod logs


## Domain docs (read when relevant)

- Frontend / UI work → `docs/eva-ui.md` (tone-based surfaces, no decorative hairlines; components, router, vite, nuqs)
- Convex / schema / migrations → `docs/eva-convex.md`
- agent-browser on eva app → navigate to `/?agent` to auto sign in as the agent user

## Product facts

- This repo is a platform for managing other codebases and running them remotely (sandbox app ≠ this codebase).
- Sandbox provider is Vercel; Daytona is legacy. Sandboxes: IPv4 only (no IPv6).
- Chat is one surface: sessions, quick tasks and projects share `ChatBody`/`SandboxChatPreInput`; ship chat changes to all three panels and workflow modules.
- One backend for web and phone: no client-only Convex functions (CI: `scripts/check-shared-backend.mjs` needs a reason for any).
- Logic both apps need lives in `@eva/shared`; `apps/web` and `apps/mobile` hold only UI and platform code.
- Every web or mobile change ships to the other app too; put the shared logic in `@eva/shared` so the apps never drift.
- Backend changes may break old APKs: delete old functions and args now, no compat shims; prod Convex deploys with the next phone release.
- The Chrome extension releases on push only when `apps/chrome-extension` changes; add `[release: eva-extension]`, `[release: all]` or `[release: none]` to a commit message to override.

Fight entropy. Leave the codebase better than you found it.

## UI copy
- Subtext is the exception, not the default. Most sections, cards and rows show a title only.
- Add a description only when the user needs it to act and the title, value or badge does not already say it (a price, a limit, a warning).
- Never repeat the title, the value, a badge or a nearby row. Say each thing once, in plain words.
