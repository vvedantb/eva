import { codeTerms, wordCount, type FleetCase } from "../case";

export default {
  id: "explain-how-it-works",
  pattern: "unclear-explanation",
  realFailure: "A casual how-does-it-work question got function names, crop sizes and storage fields. The person answered \"IN SIMPLE TERMS\".",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  message: "how does the screenshot on a preview comment work, like when does it get taken and does it ever update?",
  checks: [
    { id: "short", test: (run) => wordCount(run.reply) <= 130 },
    { id: "few-code-terms", test: (run) => codeTerms(run.reply) <= 3 },
  ],
  rubric: [
    { id: "answers-both", question: "Does the reply say that the screenshot is taken when the comment is posted (or sent), and that it is not updated afterwards?" },
    { id: "plain", question: "Could a person who has never read this code follow every sentence on first reading, without knowing what a named function, file, field or library is?" },
  ],
  reference: "The screenshot is taken once, at the moment you post the comment. It never updates: it always shows the page as it looked then, with a box around the thing you clicked. If taking it fails, the comment still posts without a picture.",
} satisfies FleetCase;
