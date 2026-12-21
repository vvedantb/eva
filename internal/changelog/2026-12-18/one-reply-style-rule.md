# One reply style rule and a brief that wins over the steps

## Before
- Reply length was set in five places and writing style in three, with no order of priority between them.
- The chat prompt said "outcomes only; no paths, code" while the Role style said "name the files".
- The implementation steps told the agent to commit even when the brief said "no commits".

## After
- One "Reply style" block holds the length and writing rules. It states the order: a length rule for this chat (coordinator rules), then Custom Instructions, then Role style, then the defaults. The visual-change report is always in full.
- The coordinator rule and the visual-change text no longer restate the override. The `render_ui` line no longer sets its own length.
- The implementation steps end with "the task description wins over these steps". The Summary starts "When you finish" instead of "After committing".
- The push step is gone: the Rules already say to run no git push.
- Prompt size (characters): chat 4,771 to 4,729; coordinator 12,048 to 11,938; implementation 2,714 to 2,683 (UI task 3,494 to 3,463).
- Layer A was not run: it needs prod briefs, and the UI detector is unchanged.
