# eva-task-brief system skill for coordinators

## Before

- Coordinators in any repo wrote task briefs with no checklist. Briefs missed known facts: platform scope, agreed dates and rules, access limits, and names that do not exist.

## After

- New always-installed system skill `eva-task-brief`, served by the `get_skill` MCP tool. It works in every repo with no install step.
- The skill covers goal, acceptance and platform scope, agreed facts copied word for word, verified names, environment, stop rules with fallbacks, the 1,500-character report rule and a Sonnet hint for read-only tasks.
- `COORDINATOR_RULES` gains one line that tells the coordinator to call `get_skill` with `eva-task-brief` before it creates a task or sends a new brief.

## Decisions

- System skill, not a file in `.agents/skills/`: a repo file reaches only that repo. The registry reaches every repo through `get_skill`.
- `alwaysInstalled`: otherwise `get_skill` returns "not installed" in repos that never installed it. Cost: a thin stub in every checkout.
- Skill text names no repo; it hydrates only the owner, name and base branch.
