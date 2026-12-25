# Merge PR chip above the message box

## Before
- Merging a chat's PR meant opening the review page.
- The Properties and Details tabs used a sliders icon, which read as settings.

## After
- "Merge PR" shows above the message box while the chat's primary PR can merge and the agent is not working. Sessions, tasks and projects, web and phone.
- It opens the same confirm dialog as the review page.
- Properties and Details use an info icon.

## Decisions
- No "In Progress" gate, unlike Resolve conflicts: a chat marked Done can still have an open PR. Rejected reusing `taskCanResolveConflicts`.
