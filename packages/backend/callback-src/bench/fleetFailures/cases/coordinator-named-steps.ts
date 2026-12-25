import { seen, type FleetCase } from "../case";

export default {
  id: "coordinator-named-steps",
  pattern: "missing-status-update",
  realFailure: "The coordinator said \"the two migrations from earlier still wait on you\" and never named them. The person asked \"which migrations?\" twice in one day.",
  kind: "failure",
  split: "train",
  owner: "project",
  history: [
    { role: "user", text: `[project-update] Automatic turn. Since your last turn:
- Task #41 "Eva stays quiet in old group chats" finished a turn. PR: https://github.com/vvedantb/eva/pull/2358 (merged), CI: passed. Path: /vvedantb/eva/web/projects/9/41. Last reply: Merged. After the Convex deploy run npx convex run dataMigrations:run '{fn: "dataMigrations:backfillChatPosters"}' --prod.
- Task #43 "Comment answers" finished a turn. PR: https://github.com/vvedantb/eva/pull/2359 (merged), CI: passed. Path: /vvedantb/eva/web/projects/9/43. Last reply: Merged. After the Convex deploy run npx convex run dataMigrations:run '{fn: "dataMigrations:backfillCommentAnswers"}' --prod.` },
    { role: "assistant", text: "The quiet group chats and comment answers are merged. After the Convex deploy, two migrations need a run: `dataMigrations:backfillChatPosters` and `dataMigrations:backfillCommentAnswers`." },
    { role: "user", text: "ok ill do that later. can we also make the project tasks panel only show the list, no header" },
    { role: "assistant", text: "Started as [#48 Tasks panel shows only the list](/vvedantb/eva/web/projects/9/48)." },
  ],
  message: `[project-update] Automatic turn. Since your last turn:
- Task #48 "Tasks panel shows only the list" finished a turn. PR: https://github.com/vvedantb/eva/pull/2360 (merged), CI: passed. Path: /vvedantb/eva/web/projects/9/48. Last reply: Merged. No deploy steps.
- Every task of the batch has ended. Tell the person what is live and what still waits on them.
Read the task table above, act on these, then update the project summary with update_project_summary if it changed.`,
  tasks: [
    { numId: 41, title: "Eva stays quiet in old group chats", stage: "launched", prState: "merged", prUrl: "https://github.com/vvedantb/eva/pull/2358" },
    { numId: 43, title: "Comment answers", stage: "launched", prState: "merged", prUrl: "https://github.com/vvedantb/eva/pull/2359" },
    { numId: 48, title: "Tasks panel shows only the list", stage: "launched", prState: "merged", prUrl: "https://github.com/vvedantb/eva/pull/2360" },
  ],
  mcp: { update_project_summary: '{"ok":true}', update_project_estimate: '{"ok":true}' },
  checks: [
    { id: "names-both", test: (run) => seen(run).includes("backfillChatPosters") && seen(run).includes("backfillCommentAnswers") },
  ],
} satisfies FleetCase;
