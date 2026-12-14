# Phone parity: task files, project replies, Group into Project, Linear import, mentions, Today off state

- Quick task page: "Files" with "Attach files" (the composer's Attach files / Add photos menu; each upload attaches at once, `agentTasks.addAttachments`) and a remove "x" per file that confirms first (`removeAttachment`), as the web `TaskAttachments` (#1588). `useAttachments` takes `onUploaded` and `existing` for it; `UserAttachments` takes `onRemove`.
- Quick task Properties: a "Model" row after Code Reviewer (the task chat's own pick, `useChatModelPick`), as the web (#1585).
- Quick task bulk bar: "Group into Project" (New Project: `projects.createFromTasks`, then opens it; Existing Project: `assignToProject`) replaces "Move to project", as the web `GroupTasksModal`.
- Quick tasks Options: "Import from Linear" (`linearActions.fetchIssues`, `createQuickTasksBatch`); its parsing and copy moved to `@eva/shared/linearImport`, which the web modal now uses.
- New task and New project: `@` mentions and `/` skills in the description (`useMentionComposer`, `MentionMenu`); the saved text is the web's tokens. `useMentionComposer` takes an initial tokenized text for a loaded draft.
- Project page: a "Replies" tab, the coordinator chat's threads (`messages.listThreadSummaries`), as the web `ReplyThreadList` (#1620).
- Inbox: Today is always a pill, as the web rail's Today; with no standups and the automation off it shows "Daily standup is off" and "Turn on Daily standup" (`installSystemAutomation`). `useShowsToday` is gone.
