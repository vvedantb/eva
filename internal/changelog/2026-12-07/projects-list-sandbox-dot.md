# Projects list: sandbox dot instead of status pills

- Project rows in the web Projects sidebar and the phone Projects list no longer show stage pills ("In Progress", "To Do", "Done") or the "N need you" pill. The group headers and the board already show the stage.
- Each row now leads with the sandbox status dot that session rows show: green while the project's sandbox is awake, grey while it is asleep, with the same tooltip.
- The question mark and the working glyph still take the dot's place, as on session rows. Grouped by stage, rows keep their app logo.
- Simple view hides the dot unless a wake failed, on web and phone (`showsSandboxStatusDot` now lives in `@eva/shared`).
