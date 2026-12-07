# Groups become projects

- Linked-session groups are gone. A project now holds related sessions, also across apps.
- "Group into project" in a session's menu (web and phone) picks other sessions and makes a project of them. The project lives in the oldest session's app; each session keeps its own app.
- "Add to project" lists projects in every app you can open, not only the session's app.
- A session an agent spins up joins the agent's project. A standalone agent and its new session become a new project.
- The group header, the chat header group badge, "Remove from group", group rename and group archive, and the three group MCP tools are removed.
- Migration `dataMigrations:groupsToProjects` turns each group with two or more live sessions into a project, then clears the old group links.
- After the migration ran, the `sessionGroups` table, `sessions.sessionGroupId` and its index, and the migration are removed.
