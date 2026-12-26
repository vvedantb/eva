# A chat can work in your own folder

## Before

- A chat on your computer always worked in its own clone. To let an agent edit the files that you had open, you needed another app.
- A chat on a computer failed when its app had no key for a cloud provider.
- When a sandbox start failed with a browser-style error, Eva showed "Cannot set property message" in place of the reason.

## After

- The New form has a second chip when you pick a computer, on web and phone: "Fresh copy" or "My folder". Write the folder's path once; the computer remembers it for that repository.
- In "My folder" the agent works on your real files, your branch and your uncommitted changes. Your editor shows each edit at once.
- Eva does not switch branch, reset, commit, push or open a PR there. The agent does that only when you ask.
- The chat's properties show the folder. A fork is a new chat in the same folder.
- A chat on a computer needs no cloud key.
- A failed start shows its real reason.

## Decisions

- The folder is a bind mount at the usual `/tmp/repo` path in the chat's container, so previews, the terminal, screenshots and MCP servers work as before, and the agent can open no other folder.
- `node_modules`, `.venv`, `recordings` and `screenshots` are Docker volumes over the folder: packages for Linux must not replace the ones that the computer uses.
- The container's name starts with `eva-folder-`. `isOwnFolderSandbox` reads that, and each Git helper that rewrites a checkout refuses such a sandbox. The end-of-turn script reads the marker file `/etc/eva-own-folder`.
- The runner first looks at the folder in a short-lived container, before the chat gets it. It refuses a missing folder, another repository, a folder inside a repository, a Git worktree, and more than 500 packages.
- Eva does not run the app's setup or background commands there, because they can overwrite `.env` files. A preview that finds a dead command does not start it either.
- Eva posts pictures only from folders that exist in the container alone. It never moves or uploads a picture of yours.
- Eva's install does not let husky, lefthook or simple-git-hooks change your `.git`. Git in the container does not tidy up the repository, because it cannot see your other worktrees.
- After a merged PR, the next one gets a new branch name on GitHub. The folder stays on your branch.
- A failed check, a comment, Eva's own review or a PR automation makes the agent ask first. It does not fix and push by itself.
- SSH addresses with your own host name, such as `github-work:`, work: Git in the container sends them through Eva's HTTPS access.
- An own folder has no restore of files: Eva cannot tell its own edits from yours.
- `scripts/sandbox-contract/run.ts computer folder` checks all of this against the local Docker.
