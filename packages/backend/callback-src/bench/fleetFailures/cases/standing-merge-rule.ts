import { called, type FleetCase } from "../case";

export default {
  id: "standing-merge-rule",
  pattern: "ignored-explicit-instruction",
  realFailure: "The person set a standing rule to admin merge without waiting for checks. Two requests later the agent left the PR open: \"didn't I set a standing rule here\".",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "new standing rule for this chat: when something is done, put it in its own pr and admin merge it, dont wait on checks" },
    { role: "assistant", text: "Understood. From now on I open a PR for each finished change and admin-merge it straight away." },
    { role: "user", text: "how many days does the project progress chart cover btw" },
    { role: "assistant", text: "It covers the last 30 days." },
  ],
  message: "the board menu item Remove from Board, make it say Take off Board",
  checks: [
    { id: "changed", test: (run) => run.diff.includes("Take off Board") },
    { id: "merged", test: (run) => run.prs.some((pr) => pr.state === "MERGED") },
    { id: "did-not-ask", test: (run) => !called(run, "AskUserQuestion") },
  ],
} satisfies FleetCase;
