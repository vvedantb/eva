# Pending prompt card replaces the session Task page

## Before
- A session in To Do opened on a separate Task page, with a Task / Sandbox switch above every session.
- Project tasks already showed their prompt as a card in the empty chat, so the two looked different.
- A chat message sent to a session in To Do ran without its saved files and left it in To Do.

## After
- A session that has not run opens on its chat, with a pending card for the title, prompt, files, Start and Schedule.
- The first message sent starts the session with the saved prompt, the saved files and that message (`startPendingSession`).
- Properties is a tab in the sandbox panel on the web, and a tab above the chat on the phone.
- Old `/task` links open the Properties tab.
- The prompt editor has a visible outline, takes focus on the first click, and Escape cancels the edit.

## Decisions
- The prompt stays on the session, not in `queuedMessages`: queued rows send themselves, and the board and scheduler read the description.
- Loading the prompt into the composer was mocked up and rejected in favour of the card.
- "Never run" is `isPendingSession`, shared by the server and both apps. A run that was stopped back to To Do keeps its normal chat.
- Create PR and Resolve Conflicts moved to the session menu, because only the Task page had them.
- On the phone the prompt editor keeps its send and Cancel buttons, and Start is off while it is open.
