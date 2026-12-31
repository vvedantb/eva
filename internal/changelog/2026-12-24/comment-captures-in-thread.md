# Screenshots for a preview comment show in its thread

## Before
- Eva's answer went to the comment's thread, but the task's screenshots and recordings stayed on its report in the project chat.

## After
- The captures that show the comment's change move to Eva's answer in the thread. All other captures stay in the project chat.
- The coordinator's update names the captures in the reply tag (`commentHintLines`), and `splitCoordinatorTurnReply` moves the ones it keeps (`_projects/reportCaptures.ts`).

## Decisions
- Move, not copy: showing them in both places keeps the project chat noisy.
- The coordinator chooses by file name, because one task turn often serves several comments. A capture it does not name stays in the project chat.
- Old threads are not changed.
