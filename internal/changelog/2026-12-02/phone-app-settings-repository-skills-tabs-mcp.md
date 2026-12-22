# Phone app settings: Repository, Skills, Tabs and MCP Config

- The phone's Settings → App list now follows the web panel's order: Repository, Skills, Tabs, Env Variables, MCP Config, Usage. Each page has the app picker, as Env Variables and Usage.
- Repository: Rename (display name), base branch and default model with traits, the Sandboxes switches (usable by other sandboxes, agent memory), and This app (deployment project for a sub-app, sandbox size, domains). Each change saves at once through `githubRepos.updateConfig`, patched in `githubRepos.list` first (`useUpdateRepoConfig`).
- Skills: Sync from GitHub (summary, warnings, error), Eva skills with Install / Uninstall, the repo's synced skills (stale last), and View contents in a sheet.
- Tabs: add a custom sandbox tab and edit, switch or delete each one; a field saves as you leave it.
- MCP Config: the root prompt (Edit in a sheet) and the repo's `.eva/mcp.json` servers.
- Shared: tab name and port rules (`appTabNameError`, `parseAppTabPort` in `@eva/shared/appTabSlug`) and the domain helpers (`@eva/shared/repoSettings`), now used by the web too. `SaveFooter` moved out of Personalisation for reuse.
