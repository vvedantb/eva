# Projects start on the owner's own AI account

- A new project's Eva chat starts on its owner's own provider account for the model, the same rule as a new session or quick task. Team only when they have none, and the picker shows Team.
- Child tasks copy Eva's account, so they now run on the owner's account too. A child task made before Eva's chat exists starts on its creator's own account.
- The backend default now calls the shared `defaultAccountForProvider` rule from `@eva/shared`, so web, phone and backend pick the same account.
- One-off fix-up for open projects seeded on Team: `npx convex run migrations:moveProjectsOffSeededTeam '{"dryRun":true}' --prod`, then `'{"dryRun":false}'`.
