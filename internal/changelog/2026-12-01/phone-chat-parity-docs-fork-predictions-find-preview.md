# Phone chat parity: doc cards, Fork session, predictions, whole-chat Find, questions in place, Open preview

- Doc card: a doc the agent wrote in a turn (`docs.listForChat`) shows under its reply, as the web `ChatDocCard`: title and first line; a tap reads it inline (markdown, up to 480 high); the open button opens the doc screen.
- Fork session: in the session menus after Regenerate title (`sandbox.forkSession`), then opens the fork. `sessionForkBlockedReason` (No sandbox / Agent working) moves to `@eva/shared`; the web menu reads it too, the phone says it in a toast.
- Composer prediction: behind the web's `composerPredictions` flag, the likely next message (`textGen.predictNextMessage`) shows as a chip above an empty composer (the phone has no ghost text); a tap fills the composer.
- Find in chat covers the whole chat: a query loads older history down to its oldest match (`messages.searchOlderByParent`), as the web `useOlderTranscript` reach.
- Answered questions sit where they were asked in the trace (`splitStepsAtQuestions`); with the trace folded they list under it, as the web.
- Open preview: the chat ⋯ menu opens the stable `/p/` link (`previewWakePath`), which wakes the sandbox if needed.
