# Pasted keys are saved as secrets, not sent in chat

## Before
- A key pasted into a message box went into the chat as plain text. The model, the team and chat search could all read it.
- Eva's secret card only helped when the agent asked first.
- One context compaction showed as two or three "Compacting context..." steps of 30 seconds, because Claude repeats its status.

## After
- A paste that holds a key opens a dialog (a sheet on the phone). Save securely stores it in the repo secrets and puts `$NAME` in the message. Paste as text keeps the old behaviour. Closing it pastes nothing.
- The key also goes into the chat's running sandbox, so the agent can use it in the same turn.
- It covers the chat box, thread replies, new work, new projects and task descriptions.
- One compaction is one step with its whole time. Chats from before this change keep their old steps.
- Logs now mask Stripe, Slack and Google keys too, because masking and paste detection share one list (`KEY_SHAPES`).

## Research
- No known key format was in about 2,350 user messages from 21 December 2026 to 1 January 2027 (production `messages`). The guard is for the rare, costly case.
- In the last 564 replies, 23 had a compaction. The median pause was 60 seconds (production, 1 January 2027).
- Ideas came from t3code#57906 and synara#2730.

## Decisions
- `$NAME`, not a chip: a pasted command still works, and the agent reads it as an environment variable.
- A dialog, not chips in the message box: nobody can send the message while a key waits.
- Saved to repo secrets, not a file that expires: this is where Eva already keeps secrets.
- Rejected for now: a `/secret` command, and compaction between messages. 21 of the 23 pauses came in the middle of a reply.

## Follow-ups
- Manager Ave and comments written inside a preview page have no guard.
- Passwords and database URLs without a telling name are not recognised.
