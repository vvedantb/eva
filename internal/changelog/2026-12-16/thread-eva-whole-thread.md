# Thread @Eva reads the whole thread

- A thread reply that @mentions Eva now sends the root plus every reply in order (author, UTC time, attachments), newest 30 replies kept, with a skipped count (`@eva/shared/threadPrompt`).
- Prompt rules: act on the latest agreed outcome, state "Acting on: … (agreed by …)" first, ask the named people when there is no clear agreement.
- First send and both retry paths build the prompt in one place (`buildThreadPrompt` in `_messages/replies.ts`).
- New `messages.threadTaskIds`: the coordinator's task creates and task messages from a thread link to its root, so a later reply shows those tasks, their PRs and stage, and the revert path (message the same task).
- Session and quick task threads show the commits Eva made from the thread and the chat's PR. No migration.
