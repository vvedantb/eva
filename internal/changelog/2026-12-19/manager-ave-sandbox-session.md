# Manager Ave runs in its own sandbox and can start projects

## Before

- Manager Ave was a Convex action that called `openai/gpt-6-luna` through the AI Gateway, with its own `aveMessages` table and run state on `aveThreads`.
- Ave could start sessions and quick tasks, but not projects.

## After

- Each user's Ave is a session with owner `{ kind: "ave", threadId }`. It runs Claude Code (Opus) in a read-only 2 vCPU sandbox, like a project coordinator. Turns, queue, stop, streaming and idle sleep are the session ones.
- The sandbox runs on the "Ave repo": an admin turns on "Use for Manager Ave" in one repo's settings (web and phone). The switch fails with the missing names when the repo has no Vercel sandbox credentials. Stored as `appSettings.aveSandboxRepoId`.
- Until an admin picks the Ave repo, the Ave chat says it is not set up yet.
- Model account: the user's own Claude account when they have one, else the Team credential.
- Ave's MCP tools: the orchestration set only (`AVE_TOOL_NAMES` in `mcp/tools.ts`), now with `create_project`. Ave sends one-off work to a session or quick task, and multi-part work to a project. It then talks to the coordinator with `send_agent_message`.
- A watched agent's wake-up is queued as an agent message on Ave's session chat.
- "New chat" (web panel, `/ave` page, phone header) archives the thread and its session and stops the sandbox.
- Ave messages live in the shared `messages` table. Old Ave history is dropped.

## Migration

- `migrations:clearLegacyAve` deletes `aveMessages` rows and clears the old run fields on `aveThreads`. It reschedules itself until done.
- A follow-up removes `legacyAveThreadFields`, `aveMessageFields` and the `aveMessages` table from the schema.

## Decisions

- Ave is a session, not a new chat type: it reuses the turn, daemon, queue and idle machinery instead of copying it.
- Access stays repo and team based: Ave works for users who can reach the Ave repo.
- Ave sessions stay out of the Sessions list and Needs you (they are not standalone).
