# Six more races found with TLA-ts model checking, round 6

- A status changed and changed straight back (Cancelled then In progress, or Code review then In progress) no longer leaves the PR closed, open or in draft by mistake. One action runs per PR (`_github/prLifecycleRun.ts`) and applies the last change asked for.
- PR webhooks that GitHub delivers out of order no longer bring back an old state, title or branch. The PR row keeps GitHub's own time for its state and details, and older events do not change them.
- A PR body edited on GitHub while Eva reads the changed files keeps the edit.
- A new queue order still applies when one of its messages has just started. Before, the whole reorder failed.
- Closing the New work dialog while it starts work, or closing it twice, no longer saves an extra draft. A draft that cannot be saved now shows an error and keeps the dialog open.
- A saved draft closed or started before its files load keeps its files. The phone app keeps them too: before, opening such a draft there and leaving it removed them.
