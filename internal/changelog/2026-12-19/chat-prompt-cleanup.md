# Chat prompts: shorter and without repeats

## Before
- Every chat message told the agent to commit with `-m "task: <first 50 characters of the message>"`, which made commit messages like "task: thsi is nice! also shouldnt attach files also be a".
- Every follow-up repeated Role style, Custom Instructions and the repo System Prompt.
- Reply style ("no paths, jargon or code") fought the Role style ("name the files and functions") on each turn.
- The first message carried a ~700-character "Duplicate/extract PR" recipe, and named `propose_session` twice.
- `render_ui` was asked for any answer with several items.

## After
- No commit line in chat prompts: the sandbox callback already commits leftover work and pushes it at the end of each turn (`persistTurnWork` in `callback-src/runtime/turnPersist.ts`). Task runs keep their commit step, because the callback skips them.
- Follow-ups hold the settings while they are unchanged: `buildSessionPrompt` stores an `instructionsHash` in the chat's held context (`_sessions/coordinatorContext.ts`), and sends them again after a change or a "Context compacted" turn. Claude chats only; other providers still get them every turn.
- Reply style applies only when no Role style is set (`REPLY_STYLE_INSTRUCTION`).
- The extract-PR recipe is the new always-installed system skill `eva-extract-pr`; the prompt names it in one line. The second `propose_session` line is gone.
- `render_ui` is for closed questions and option comparisons only (`CHAT_UI_INSTRUCTION`).
