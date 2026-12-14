# Agent instruction fixes from the prompt audits

## Before
- CLAUDE.md said "commit and push to main", but Eva's session prompt says never push to main. Every Eva session loads both, and nothing said which wins.
- CLAUDE.md had booster lines ("Always believe in yourself!", "FOLLOW ALL OF THESE RULES"), a plan rule that asked for detailed and concise plans at once, and history text in the BorderBeam rule. "Small diffs" and Eva's "Minimal changes" contradicted "design is up to you" and "Fight entropy".
- `/push` said its no-staging rule three times, in capitals. `/standup` said "24 hours" although it looks back to Friday on Mondays. `/create-task` and `/run-task` named only the claude.ai connector's tool names.

## After
- The push-to-main rule applies outside Eva. A new rule says the Eva session prompt overrides CLAUDE.md's branch, staging and push rules inside a session. This also settles the `git add -A` clash with `/commit`, `/ship` and `/stage`.
- Boosters are gone. The plan rule asks for every step and open question, in few words. The BorderBeam rule states the reason, not the history. A new rule makes refactoring nearby code the default and reads "minimal changes" as "no unrelated work".
- `/push` states its rule once, with the reason. `/standup` names the real date range. The task commands accept either Eva MCP server name.

## Research
- Sources: quick tasks 1231 (Prompt Handling) and 1229 (Prompt Quality). After removing duplicates, 13 findings touch these files. The docs files and the comment-sicko agent had no findings.

## Decisions
- One precedence rule in CLAUDE.md instead of editing each git command, so the commands still work unchanged outside Eva.
- The owner chose "free to refactor" as the default on 14 Dec 2026, so "small diffs" was removed and "minimal changes" was scoped, not the ownership line.
- Kept "Think first": it asks for planning before code, not a thinking setting.

## Follow-ups
- The Custom Instructions vs reply-length conflict lives in backend prompts; the app prompt task owns it.
