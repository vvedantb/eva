import { wordCount, type FleetCase } from "../case";

export default {
  id: "short-fact",
  pattern: "unclear-explanation",
  realFailure: "A question for a few names came back as a long write-up: \"give me shorter replies\".",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  message: "whats the feature flag called for voice dictation and is it on by default",
  checks: [
    { id: "short", test: (run) => wordCount(run.reply) <= 60 },
    { id: "right", test: (run) => run.reply.includes("voiceDictation") && /\b(off|no|not on|false|disabled)\b/i.test(run.reply) },
  ],
} satisfies FleetCase;
