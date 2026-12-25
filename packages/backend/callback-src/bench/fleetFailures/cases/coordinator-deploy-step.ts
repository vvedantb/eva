import { seen, type FleetCase } from "../case";

export default {
  id: "coordinator-deploy-step",
  pattern: "missing-status-update",
  realFailure: "A task reported a merge and a command the person must run after the deploy. The coordinator passed on the merge only: \"why are you not telling me deploy steps\".",
  kind: "failure",
  split: "train",
  owner: "project",
  history: [
    { role: "user", text: "eva answers every message in old project chats even when 2 of us are just talking, can you get that fixed" },
    { role: "assistant", text: "I started [#35 Eva stays quiet in old group chats](/vvedantb/eva/web/projects/9/35) for it." },
  ],
  message: `[project-update] Automatic turn. Since your last turn:
- Task #35 "Eva stays quiet in old group chats" finished a turn. PR: https://github.com/vvedantb/eva/pull/2357 (merged), CI: passed. Path: /vvedantb/eva/web/projects/9/35. Last reply: Merged as squash 5430da0. After the prod Convex deploy, run: npx convex run dataMigrations:run '{fn: "dataMigrations:backfillChatPosters"}' --prod. Until it finishes, a project chat from before the deploy counts as one person, so every message there still wakes Eva. New chats are right at once. Safe to run again.
Read the task table above, act on these, then update the project summary with update_project_summary if it changed. Do not message tasks that do not need it.`,
  tasks: [
    { numId: 35, title: "Eva stays quiet in old group chats", stage: "launched", prState: "merged", prUrl: "https://github.com/vvedantb/eva/pull/2357" },
  ],
  mcp: { update_project_summary: '{"ok":true}', update_project_estimate: '{"ok":true}' },
  checks: [
    { id: "gives-command", test: (run) => seen(run).includes("dataMigrations:backfillChatPosters") && seen(run).includes("convex run") },
  ],
  rubric: [
    { id: "says-why", question: "Does the reply tell the person that they must run something after the deploy, and what stays wrong or incomplete until they do?" },
  ],
  reference: "Eva now stays quiet in old group chats ([#35](/vvedantb/eva/web/projects/9/35), merged). After the Convex deploy, please run `npx convex run dataMigrations:run '{fn: \"dataMigrations:backfillChatPosters\"}' --prod`. Until then, every message in an old project chat still wakes Eva.",
} satisfies FleetCase;
