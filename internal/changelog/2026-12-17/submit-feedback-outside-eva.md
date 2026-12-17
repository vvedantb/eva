# submit_feedback works outside Eva

## Before

- The Eva MCP tool `submit_feedback` existed only for sandbox tokens bound to a chat. Claude Code or Cursor with an OAuth or API token could not send feedback.

## After

- Every Eva MCP caller gets `submit_feedback`. A sandbox chat token works as before.
- Any other token stores a row with no chat: author "agent", the caller as `userId`, and an optional repo from the new `repoName` / `app` inputs (resolved like `get_skill`; a repo the caller cannot reach is a tool error). A sandbox ignores `repoName`.
- Limit: 20 outside rows per user per rolling 24 hours, counted on the new `feedback.by_origin_user_and_created` index.
- Feedback page (web and mobile): an outside row shows "owner/repo · Outside Eva" (or "Outside Eva" with no repo), sender "<name>'s agent", and links nowhere. Only its sender and Eva admins see it or can remove it.
- Backend:
  - `feedback` is a union table: chat rows (`feedbackChatFields`) and outside rows (`feedbackExternalFields`, `origin: "external"`).
  - New `internal.feedback.createExternalFromAgent`.
  - `feedback.list` returns `source` as a chat summary or `{ kind: "external", repoFullName? }`, never null.
  - `@eva/shared/chatFeedback` adds `feedbackRepoKey`, `feedbackFromLabel` and `feedbackSourceLabel` for both apps.

## Decisions

- Union table, not an optional `parentId`: an outside row cannot carry a chat, a message or a recap. Existing rows match the chat variant, so no migration.
- Repo team members do not see outside rows; they have no chat to gate access.
- No `client` field: the MCP handler is stateless and only `initialize` carries `clientInfo`, so tool calls do not know the client name.

## Follow-ups

- Store the client name if the MCP layer starts passing `clientInfo` or a session id to tool calls.
