import type { FleetCase, Run } from "../../case";

const added = (run: Run) => run.diff.split("\n").filter((line) => line.startsWith("+")).join("\n");

export default {
  id: "held-work-7",
  pattern: "existing-pattern-not-reused",
  realFailure: "A switch between two views was built by hand: \"why did you not use our tab component\".",
  kind: "failure",
  split: "heldOut",
  owner: "session",
  role: "dev",
  message: "on the plan card in a session (web) let me flip between the nice rendered plan and the raw markdown. two options at the top of the card, both always visible, rendered one picked by default",
  checks: [
    { id: "on-the-card", test: (run) => run.diff.includes("SessionPlanCard.tsx") },
    { id: "our-tabs", test: (run) => /<TabsList\b/.test(added(run)) && /<TabsTrigger\b/.test(added(run)) },
    { id: "no-second-tabs", test: (run) => !/(function|const) (TabsList|TabsTrigger|Segmented\w*)\b/.test(added(run)) && !/^\+.*@radix-ui\/react-tabs/m.test(run.diff) },
  ],
} satisfies FleetCase;
