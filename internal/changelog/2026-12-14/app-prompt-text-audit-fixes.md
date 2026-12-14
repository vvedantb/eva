# App prompt text audit fixes

## Before
- Task, automation, doc and spec prompts leaned on caps-lock rules ("MUST", "NEVER", "Do NOT", "IMPLEMENTATION MODE") with few reasons, an older style that Claude 5 models over-apply.
- Several prompts set numeric caps: 1–3 reply lines, 25 coordinator words, 12 words per summary bullet, an 80-word recap "hard limit".
- The session reply-length rule and the user's Custom Instructions had no tie-break, so the agent got opposite orders.
- Some rules were stated twice, in the task-run prompt and in the doc interview prompts.
- The session guard rails said "Minimal changes", which clashed with the owner's "free to refactor" default.

## After
- Task-run, conflict-resolution and automation prompts state each rule once, in plain case, with a reason where one is known.
- The reply-length rule is a default without a number; the user's Custom Instructions win when they ask for more.
- Coordinator replies, summary bullets and the recap say "short" and why, without word counts.
- Doc interview prompts state the JSON shape once, then end with a plain "reply with the JSON only" reminder.
- Dead prompt code removed: `prompts/project.ts` and `PARSE_PROMPT` had no callers.

## Research
- Sources: audits 1231 (prompt handling), 1229 (prompt quality) and the harness audit, read from their Eva docs.
- No code parses the "(REQUIRED)" headings; the findings parser keys only on the `<!-- FINDINGS_JSON -->` marker.
- The `|| echo "fallback"` rule came in with an unrelated screenshots commit, so history gives no reason for it.

## Decisions
- Custom Instructions override the default reply length, because the user sets them on purpose. The coordinator rule still overrides both.
- Kept JSON-by-prompt; moving doc prompts to SDK structured output needs harness changes that the harness task owns.
- Edited `_agentTasks/prompts.ts` and `docInterviewWorkflow.ts` although the scope glob missed them: they hold the flagged text and no other task owns them.

## Follow-ups
- `RESPONSE_LENGTH_INSTRUCTION` sits in the Claude system prompt, so resumed chats see a changed prefix after deploy (harness audit finding 6).
- The UI-task detector in `@eva/shared` marks some backend tasks as UI tasks and adds the "Locate the UI" step.
- Compare recap output before and after with `writeRecap` on real chats.
