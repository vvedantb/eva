# Cross-repo project tasks open their PR to their own base

- A project task outside the project's home repo no longer targets the project branch, which exists only in the home repo. It uses its own base branch, else the repo default.
- The rule lives in `resolveTaskWorkflowBaseBranch`. The prompt, PR record, workflow and sandbox checkout all read it.
