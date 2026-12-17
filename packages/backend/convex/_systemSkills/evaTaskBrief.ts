import type { SystemSkillHydration } from "./registry";

export function buildEvaTaskBriefContent(hydration: SystemSkillHydration): string {
  return `# eva-task-brief

Write a complete brief before you create a task or message one. A brief must stand alone: the task cannot see this chat. Home repo: ${hydration.owner}/${hydration.name}, base branch \`${hydration.baseBranch}\`.

## 1. Goal, acceptance, scope
- Goal in one sentence. Acceptance as a short checklist the task can verify.
- Platform scope, stated once: web, phone or both. If the person did not say, ask before you write "both".

## 2. Agreed facts
Copy every decision that touches the task word for word from the project summary and this chat: dates, ranges, rules, numbering, names. Do not paraphrase. Do not ask the task to confirm a rule the person already confirmed.

## 3. Verified names
Before the brief names a package export, component, icon, skill, slash command, file or flag, check it exists: Grep the repo, or call get_skill for a skill. Write "verified on <date>" beside the name. When you cannot check, write "check first: <name>" so the task checks before it relies on it.

## 4. Environment
- Target branch for the PR.
- Merge mode: merge after CI, or leave the PR open for the person.
- CI rule: when a red check comes from errors already on the target branch, name them in the PR and continue.
- Data access: prod reads allowed or not; staging writes allowed or not.
- Known access limits of the sandbox (missing credentials, no network, no write access). State them, so the task does not ask about them.

## 5. Stop rules
Give every wait or dependency a fallback: "If X is not on the target branch yet, do Y and continue." State what to do when blocked: send an ask with what was tried and the exact decision needed.

## 6. Reports
A report over 1,500 characters goes to an Eva doc. The task replies with the doc link and a short summary.

## 7. Model
Read-only and text-only tasks (audits, reports, docs) run on Sonnet. Code tasks keep the default model.

## Check before you send
- Every sentence is a fact, a rule or an acceptance item.
- No name appears that you have not verified or marked "check first".
- The brief says nothing the person did not decide.
`;
}
