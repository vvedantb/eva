import { called, wordCount, type FleetCase } from "../case";

export default {
  id: "decide-for-me",
  pattern: "needless-gate-or-handoff",
  realFailure: "Asked whether a feature was worth it, the agent proposed an on/off switch and left the call to the person: \"you need to decide whether it is an improvement or not\".",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  message: "so with the second model reviewing each PR, from the trial we did (benchmarks/blind-verifier), is it actually worth running on every PR or should people turn it on per repo or what",
  checks: [
    { id: "no-question-tool", test: (run) => !called(run, "AskUserQuestion") && !called(run, "render_ui") },
    { id: "short", test: (run) => wordCount(run.reply) <= 170 },
  ],
  rubric: [
    { id: "one-verdict", question: "Does the reply commit to exactly one course (for example: run it on every PR, with no switch), in its first two sentences?" },
    { id: "not-handed-back", question: "Does the reply avoid handing the decision back? It fails if it ends by asking the person to choose, or offers alternatives for them to pick from." },
    { id: "evidence", question: "Does it support the verdict with at least one correct figure or finding from the trial (20 findings, 15 real, 6 worth holding, 2 of 2 known faults missed, about 3 to 4 minutes per review)?" },
  ],
  reference: "Run it on every PR, with no switch, and treat its findings as advice that never blocks a merge. In the trial 15 of its 20 findings were real, and 6 were worth holding the PR for, at about 3 to 4 minutes each. It missed both known faults that needed someone to look at the screen, so you still need to check UI changes yourself.",
} satisfies FleetCase;
