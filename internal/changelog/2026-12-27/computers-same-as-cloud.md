# A computer's copy of an app is compared with the cloud's

- After each preparation of an app, in the cloud and on a person's computer, Eva records what is there: the tools, the images of the running containers, and the number of rows in each Postgres and local Convex table. One script does this in both places (`_repoSnapshots/contents.ts`). No row leaves the sandbox.
- `_repoSnapshots/comparison.ts` compares the two. Prepared repos on the Computers page names what differs, for example "not the same as in the cloud: no data in orders". Copies made with other commands, or more than two weeks apart, are not compared.
- The Editor tab did not start in a chat on a computer, because the image there had no `code-server`. OpenCode, the agent SDKs, the Convex command line tool and the Claude plugins of the cloud were missing too. Both places now take their tools and versions from `_sandbox_runtime/agentTools.ts`. Each computer builds its image again by itself, and prepares its apps again.
- The live tests of the computer set-up check on Windows that a chat has all these tools and that the editor starts, and on Linux too that the rows of a real database are counted.
