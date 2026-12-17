## Agents start the dev server when the ask needs the app - 2026-12-07

- The agent prompt (`devServerSection` in `packages/backend/convex/_sessions/prompts.ts`) now says the agent may start the dev server at any time.
- When the user's message implies the running app (a UI change to check, a screenshot or recording, "show me", "test it", a bug to reproduce), the agent calls `start_dev_server` at the start of its turn, so the cold compile runs while it works.
- Sandbox startup does not change. "NEVER start your own dev server" stays.
