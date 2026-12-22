# eva-info system skill: ask Eva about Eva

## Before

- No skill explained the platform. Questions such as "how do I add a secret?" were answered from the model's guess or from the user's own repo.

## After

- New always-installed system skill `eva-info`, served by `get_skill` in every repo. It loads when the user asks how Eva works, or by `/eva-info`.
- It covers sessions, chat, the sandbox, pull requests, projects, Manager Ave, routines, automations, documents, skills, models, secrets, MCP, teams, settings, shortcuts and common problems.
- Links to pages use the paths of the app the chat runs in.
- Questions about the user's own setup go to the eva MCP tools first. When the guide has no answer, Eva says so.

## Decisions

- System skill, not a file in `.agents/skills/`: a repo file reaches only this repo.
- Shortcuts, models, built-in automations, sandbox sizes, idle times and limits come from the app's own constants, so they cannot go stale. The rest is prose: change it in `_systemSkills/evaInfo.ts` when a feature changes.
- `eva-ask` stays: it explains the repo's code, `eva-info` explains the platform.
