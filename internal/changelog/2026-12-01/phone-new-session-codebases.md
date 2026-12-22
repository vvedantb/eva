# Phone new session: extra codebases and saved groups, as the web

- The repo sheet on the phone's new session screen is now the web `CodebasesPicker`: Saved groups (yours apply, the picked one can be deleted; another app's group switches to that app), Apps (picks the session's app), Also clone (ticks extra codebases; a colliding repo name is disabled, as the backend rejects it), Install dependencies, and "Save as group…".
- Linked codebases show as chips under the heading with a remove button. `chats.start` gets `linkedRepoIds`, `repoGroupId` and `installDependencies`, as the web.
- The codebase rules (`pickableCodebaseRepos`, `isCodebaseLinked`, `toggleLinkedCodebase`, `codebaseNameCollides`, `resolveRepoIds`, `resolveRepoGroupId`) moved to `@eva/shared/codebases`; the web re-exports them.
