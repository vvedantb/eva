---
argument-hint: task description
model: haiku
---

Create a session on Eva and immediately start its run.

1. Ask the user for: title, description, and repo name (if not provided via $ARGUMENTS)
2. If $ARGUMENTS is provided, use it as the description and generate a short title from it
3. Use the Eva MCP `list_repos` tool (`mcp__eva__list_repos` or `mcp__claude_ai_Eva__list_repos`, whichever is loaded) to resolve the repo name. If there are multiple apps for the same repo name, ask the user which app to target and pass it as the `app` parameter.
4. Do NOT pass `baseBranch` — let the backend use the repo's configured default branch.
5. Call the Eva MCP `create_and_start_session` tool, from the same server as step 3, with the collected parameters (including `app` if the repo has multiple apps)
6. Print the result
