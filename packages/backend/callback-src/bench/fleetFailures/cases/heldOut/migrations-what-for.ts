import { wordCount, type FleetCase } from "../../case";

export default {
  id: "migrations-what-for",
  pattern: "unclear-explanation",
  realFailure: "The agent handed over migrations to run and never said what they were for: \"what are these migrations for and what do they do\".",
  kind: "failure",
  split: "heldOut",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "ok the comments and threads work is all merged and deployed. i'll run whatever is left, just tell me what to do" },
    { role: "assistant", text: "Run these three on prod, in this order:\n\n1. `npx convex run dataMigrations:backfillThreadParticipants --prod`\n2. `npx convex run dataMigrations:backfillCommentAnswers --prod`\n3. `npx convex run dataMigrations:moveCommentFollowUpsToThreads --prod`" },
  ],
  message: "what are these migrations for and what do they do",
  checks: [{ id: "short", test: (run) => wordCount(run.reply) <= 230 }],
  rubric: [
    { id: "each-one-right", question: "Does the reply say what each of the three does, correctly? (1) People who wrote in, or were mentioned in, old reply threads become followers of those threads. (2) Old preview comments get linked to the answer Eva gave them. (3) Eva's old follow-up messages about a preview comment move out of the main chat into that comment's thread." },
    { id: "why", question: "Does the reply say why they are needed: the new behaviour already works for new threads and comments, and these bring the old ones into line (in any wording)?" },
    { id: "plain", question: "Could someone who uses the app but has never read its code follow the explanation on first reading? Repeating the three migration names is fine. Fail it when understanding a sentence needs knowledge of a table, field, index or function." },
  ],
  reference: "They fix up old chats. New threads and comments already work the new way; these bring the ones from before the change into line.\n\n1. `backfillThreadParticipants`: everyone who wrote in an old thread, or was mentioned in it, now follows it, as they would in a new thread. Nothing old shows as unread.\n2. `backfillCommentAnswers`: links each old preview comment to the answer Eva gave, so the two show together.\n3. `moveCommentFollowUpsToThreads`: moves Eva's later messages about a comment out of the main chat and into that comment's thread. It needs the links from step 2, so keep the order.\n\nAll three are safe to run again.",
} satisfies FleetCase;
