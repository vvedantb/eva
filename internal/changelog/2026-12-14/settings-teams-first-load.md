## Settings and teams first load: no empty states or late sections before data - 2026-12-14

- Audit method: Chrome CPU throttle (4x, as 20x kept the dev server from starting for 35 s), layout-shift observer and a sampler of page text and height. Convex replies were not delayed.
- Team detail: members, codebases and codebase lists were read as `[]` while loading, so the Members and Codebases tabs showed their empty state first. The tab area now shows the existing "Loading team" spinner until the lists answer (`TeamDetailClient`).
- Team Artifacts tab: showed "no artifacts" while loading. It shows a spinner now (`TeamArtifactsTab`).
- Repo MCP Config: the Connections section appeared late and pushed "Repo MCP servers" down. The page now waits for the connectors query (`McpConfigClient`, `RepoConnectionsSection` takes `connectors`).
- Repo Skills: the page was blank until skills loaded, and "Eva skills" drew empty. It waits for both queries (`SkillsClient`).
- Repo Tabs: "No custom tabs yet" showed while loading. It shows a spinner now (`TabsSettingsClient`).
- Not fixed: the rail sidebar moves 22 px when it finishes loading (sidebar task). Logo Upload/Change label in app settings changes when the logo loads (no layout shift). Phone has no equivalents of these pages.
