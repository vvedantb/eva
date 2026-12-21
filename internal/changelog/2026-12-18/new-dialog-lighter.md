# New dialog: fewer chips, smaller prompt, Save shortcut

## Before
- The chip row always showed 7 chips: app, priority, model, branch, tags, project and schedule.
- The prompt box started 160px tall (phone: 160px).
- Only "Run now" had a shortcut (Mod+Enter).

## After
- Priority, Tags, Project and Schedule sit behind one "More" chip. A chip shows when it has a value (for example, a loaded draft with tags) or after "More" is pressed. The rule is `newWorkMoreChips` in `@eva/shared/newWork`, used by web `NewWorkForm` and phone `session/new`.
- The prompt starts 72px tall on web (phone: 96px) and grows with the text.
- New shortcut `saveNewWorkToBoard` (Mod+Shift+Enter) saves to the board. Its hint shows on the button.
- "Attach files" is a chip at the start of the web chip row (`AttachFilesChip`), as on the phone; attached files list above the chips, with no "Files" label.
- The web "Drafts (N)" menu was already in the dialog footer; no change.
