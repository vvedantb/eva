# Phone: preview comments, queue switch guard, recap revision, unread automations

- Preview comments: "Preview comments (N)" in the chat ⋯ menu opens a sheet with the web drawer's cards (element, note, Eva's reply, Resolve / Reopen, View in chat), grouped by page, Open / Resolved with counts. The grouping, resolved rule and copy moved to `@eva/shared/previewComments`; the web drawer and card use them.
- Queue switch guard: as the web `useChatQueueGate`, changing the model or account while queued messages wait out a usage limit asks "Send queued messages now?" and then calls `queuedMessages.switchCredential` (`useQueueSwitchGuard`). The copy is shared (`QUEUE_SWITCH_COPY`, `queueSwitchDescription`, `queueSwitchAccountLabel`, `modelDisplayLabel` in `@eva/shared/usageLimitRecovery`).
- Recap revision: the PR recap shows "Revise recap (N)" for queued Ask Eva feedback (`docs.reviseRecapFromFeedback`); the rule is `recapRevisionCount` in `@eva/backend`, used by both apps.
- Unread automations: the Projects tab's Automations pill reads "Automations N" while runs are unread (`automations.countUnreadAll`, the web rail badge).
