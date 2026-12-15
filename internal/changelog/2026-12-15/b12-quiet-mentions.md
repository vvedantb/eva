# A mention between people does not run Eva

## Before
- Only project coordinator chats kept a message that `@`-mentions only teammates quiet: stored, no Eva turn.
- In session and task chats every message ran Eva, mention or not.
- `@Eva` was in the mention picker of coordinator chats only (web and phone).
- A quiet coordinator message still reopened a Done project, and Eva never saw it later.

## After
- Every session chat (standalone sessions, project task chats, the coordinator) follows one rule: a person's message that `@`-mentions only teammates is stored as a quiet row (`messages.quiet`) and starts no turn. No mention, `@Eva`, or `@Eva` with people runs Eva.
- The teammate gets the unread mention and the Jev-routed email as before (`notifyChatMentions`).
- The quiet check runs before the open-ask answer, `reopenMergedTask` and `reopenDoneSession`, so a question to a coworker does not answer Eva's ask, reopen a merged task or reopen a Done session.
- People are counted with the notification's team filter: a non-member or a self mention counts as none, so Eva runs.
- Quiet applies only to a person typing into an existing chat (`chats.send`, preview-link sends). MCP sends, system, orchestrator and coordinator-link sends, a new project's first message and the first message of a task or project chat always run.
- Eva's next turn opens with "People said since your last turn:" and `Name: text` lines for the quiet rows since her previous turn (newest 20 rows, 4,000 characters).
- The "Messages between people" rule moved from the coordinator prompt to the shared chat prompt.
- `@Eva` is in every repo chat's mention picker, with the badge "Agent" (was "Coordinator"). The web paints a quiet send as a plain bubble with no thinking row (`expectedChatMessageRoute`).

## Migration
None. `messages.quiet` is optional.

## Follow-ups
- Ship the phone release for the `@Eva` picker in session and task chats.
