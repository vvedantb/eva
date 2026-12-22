# Preview comments in projects: results, markdown and questions in the thread

## Before

- In a project chat, a comment's thread in the comments drawer stopped at the coordinator's "I've asked #N to do it". The result came later from a wake turn and never reached the thread.
- Eva's posts in the drawer showed raw markdown (`**bold**`, `[label](/owner/repo/…)`). A relative Eva path inside the preview proxy pointed at the previewed app.
- A coordinator question asked about a comment showed only in the Eva chat. In the drawer the thread said "I pinned one question" with no way to answer.

## After

- When the coordinator messages a task during a turn that answers a preview comment, `previewCommentTasks` links the comment to that task (`linkTurnCommentsToTasks`, called from `recordCoordinatorSend` and `createTasksFromCoordinator`).
- A wake about that task lists the open linked comments (`commentHintLines`). On a "[project-update]" turn the coordinator wraps the result in `<reply to="commentId">`. `splitCoordinatorTurnReply` then quotes the comment, even as the only part (`quoteSinglePart`). Only preview comments can be quoted on wake turns.
- The drawer thread and the card's reply read every Eva post about a comment: its answer plus each reply that quotes it (`evaPostsOf`, new `messages.by_reply_quote` index). An answer that quotes a different message of a split reply is skipped.
- Eva posts in the thread render markdown with `PreviewPostMarkdown`, from `parseThreadMarkdown` in `@eva/shared/threadMarkdown`: no HTML, and only http(s) or absolute-path links. The backend makes Eva paths absolute (`WEB_APP_URL`). The phone already rendered markdown and gets the absolute links.
- `pinnedQuestion.messageId` records the reply that asked. `previewComments.question` returns the pinned question when one of the comment's Eva posts asked it. `previewComments.answerQuestion` sends the answer as a chat message and unpins it, like the chat's card. Both have `…ByToken` twins for the preview proxy. Web and phone show the question card under the thread.

## Decisions

- Comments are not resolved automatically.
- The coordinator chooses which wake reply answers which comment: one task often works through several comments in turn, so only the coordinator knows which one an update finishes.
- The question is parsed on the server, and `ParsedQuestion`, `formatQuestionAnswers` and `buildStructuredAnswer` moved to the zod-free `@eva/shared/questionAnswers`. Importing `pendingQuestion` pulled all of zod into the comments bundle (409 KiB gzip).
- A small markdown parser instead of `marked` or the chat's `streamdown`, which is banned from the bundle.
- The comments bundle budget moved from 300 to 305 KiB gzip. The bundle is now 300.3 KiB (baseline 295).

## Follow-ups

- The chat's inline question card can anchor on `pinnedQuestion.messageId` instead of guessing by time.
