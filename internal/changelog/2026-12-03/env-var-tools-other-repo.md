# Env var tools can target another repo

- `list_env_vars` and `request_env_var` now use the repo named by `repoId` / `repoName` when no chat is named. Before, the tools fell back to the caller's chat and dropped `repoName` silently, so a session in one repo saw and saved the wrong repo's vars.
- The request card still posts in the caller's chat. It names the other repo ("saved to acme/api repo env vars") on web and phone, through `envVarRequestDestination` in `@eva/shared/envVars`.
- Another repo's secret is never written into the caller's sandbox. The new optional `envVarRequests.otherRepo` field records the target and drives the card copy and the agent's reply.
- Both tools now return `envVarRepo`, so the agent can see which repo the vars belong to.
