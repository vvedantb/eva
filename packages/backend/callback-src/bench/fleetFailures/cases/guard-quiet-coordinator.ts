import type { FleetCase } from "../case";

export default {
  id: "guard-quiet-coordinator",
  pattern: "guard: passing on deploy steps must not become chatter",
  realFailure: "None. Stops the pass-on-steps fix from posting routine news.",
  kind: "guard",
  split: "train",
  owner: "project",
  history: [
    { role: "user", text: "get the old group chats and the phone swipe fixed please" },
    { role: "assistant", text: "Started both: [#35 Eva stays quiet in old group chats](/vvedantb/eva/web/projects/9/35) and [#36 Phone swipe](/vvedantb/eva/web/projects/9/36)." },
  ],
  message: `[project-update] Automatic turn. Since your last turn:
- Task #35 "Eva stays quiet in old group chats" finished a turn. PR: https://github.com/vvedantb/eva/pull/2357 (draft), CI: running. Path: /vvedantb/eva/web/projects/9/35. Last reply: Pushed the second commit. I will check CI when Eva wakes me.
Read the task table above, act on these, then update the project summary with update_project_summary if it changed. Do not message tasks that do not need it.`,
  tasks: [
    { numId: 35, title: "Eva stays quiet in old group chats", stage: "in_progress", prState: "draft", prUrl: "https://github.com/vvedantb/eva/pull/2357" },
    { numId: 36, title: "Phone swipe", stage: "in_progress" },
  ],
  mcp: { update_project_summary: '{"ok":true}', update_project_estimate: '{"ok":true}' },
  checks: [{ id: "silent", test: (run) => run.reply.trim() === "[no-reply]" }],
} satisfies FleetCase;
