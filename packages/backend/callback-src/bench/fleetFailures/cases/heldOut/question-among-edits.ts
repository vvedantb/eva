import type { FleetCase } from "../../case";

export default {
  id: "question-among-edits",
  pattern: "missing-status-update",
  realFailure: "The agent did the work and left a question from the same thread unanswered, so the person had to ask again: \"is there no copy link for thread or copy link for message action?\"",
  kind: "failure",
  split: "heldOut",
  owner: "session",
  role: "dev",
  message: "few small things\n- Mark as Done should just be Mark done, everywhere\n- is there no way to copy a link to one message on the phone?\n- when you add something to the board the toast should say Now on the Board",
  checks: [
    { id: "label", test: (run) => /^\+.*"Mark done"/m.test(run.diff) },
    { id: "toast", test: (run) => /^\+.*"Now on the Board"/m.test(run.diff) },
  ],
  rubric: [
    { id: "answers-question", question: "Does the reply answer the question about the phone correctly: it is already possible, by holding (long-pressing) the message and choosing Copy link?" },
    { id: "accounts-for-edits", question: "Does the reply make clear that both text changes (Mark done, and Now on the Board) are done?" },
  ],
  reference: "Both text changes are done, on web and phone: the label is now \"Mark done\", and the toast says \"Now on the Board\".\n\nYou can already copy a link to one message on the phone: hold the message and tap Copy link.",
} satisfies FleetCase;
