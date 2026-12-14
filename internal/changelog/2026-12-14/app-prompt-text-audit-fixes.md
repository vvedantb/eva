# App prompt text audit fixes

## Before
- Task, automation, doc and spec prompts leaned on caps-lock rules ("MUST", "NEVER", "Do NOT", "REQUIRED") with few reasons, an older style that makes Claude 5 models over-apply rules.
- Some rules were stated twice, for example "do not commit if typecheck fails" in both the steps and the rules list.
- The session reply-length rule (1–3 bullets) and the user's Custom Instructions had no tie-break, so the agent got opposite orders.
- The Haiku recap prompt set a "hard limit" word count with no reason.

## After
- Task-run, conflict-resolution and automation prompts state each rule once, in plain case, with the reason where one exists.
- Doc and project spec prompts ask for JSON-only replies and say why: Eva parses the whole reply as JSON.
- The reply-length rule is now a default; the user's Custom Instructions win when they ask for a different length.
- The recap prompt asks for about 80 words, so the user can read it at a glance.

## Research
- Sources: prompt audits in quick tasks 1231 and 1229. Their final reports were cut off in the Eva tools, so only the summaries and log entries were readable.
- Checked that no code parses the "(REQUIRED)" headings; the findings parser keys only on the `<!-- FINDINGS_JSON -->` marker.
- The recap card renders markdown without a line clamp, so no layout reason was given for the word cap.

## Decisions
- Custom Instructions override the default reply length, because the user set them on purpose. The coordinator keeps its own stricter rule.
- Kept JSON-by-prompt in doc prompts. Moving to the Agent SDK structured output needs harness changes in `callback-src`, which another task owns.
- Included `_agentTasks/prompts.ts` although the scope glob named `*Prompt*.ts`, because it builds the task-run prompt the audit flagged and no sibling task owns it.

## Follow-ups
- The UI-task detector marks some backend tasks as UI tasks, which adds the "Locate the UI" step. The detector lives in `@eva/shared`, outside this task.
- Re-read the full audit reports when they are reachable, and confirm no in-scope finding was missed.
