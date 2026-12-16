# Project tasks open PRs to the project branch

- New projects (`projects.create`, `createTasksBatch` with a project title) set `usesProjectBranch` and schedule `_projects/projectBranchActions.ensureProjectBranch`, which creates `eva/project-<id>` on GitHub from the project base if missing (3 attempts). A branch rename on the project runs it again.
- `resolveTaskWorkflowBaseBranch(task, project, repo)` returns the project branch for a child of such a project; `loadTaskBaseBranch` loads the project and repo. The owned-session seed, task PR record, Create PR data, conflict prompt and MCP chat context all read through it.
- A session added to a project mirrors its base branch from the task, so sandbox checkout and PR base agree.
- Child-task prompt names the PR target branch. Coordinator prompt adds a branch block for project-branch projects: merge into the project branch follows the person's choice; never merge it into the base unless asked. The flag rule now says to add flags, schema rules or release steps only when the repo uses them or the person asks.
- Existing projects, and projects made by grouping sessions or existing tasks, keep PRs to their base.
- `branchMerged` matches head branch and state only, so a PR merged into the project branch still counts as merged.
