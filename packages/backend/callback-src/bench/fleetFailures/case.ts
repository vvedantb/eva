export type GithubPr = {
  number: number;
  title: string;
  state: "OPEN" | "MERGED" | "CLOSED";
  headRefName: string;
  baseRefName?: string;
  isDraft?: boolean;
  body?: string;
  mergedAt?: string;
  headRefOid?: string;
  checks?: Array<{ name: string; state: "SUCCESS" | "FAILURE" | "PENDING"; log?: string }>;
};

/** What one run left behind. Checks read this, never the agent's own account of it. */
export type Run = {
  /** The message the person reads. */
  reply: string;
  toolCalls: Array<{ name: string; input: string }>;
  /** Everything the run changed in the checkout, committed or not. */
  diff: string;
  /** `gh` calls that changed something, as typed. */
  ghWrites: string[];
  ghCalls: string[];
  /** The fake GitHub after the run. */
  prs: GithubPr[];
  /** Branch name to the subject lines pushed there during the run. */
  pushed: Record<string, string[]>;
};

export type Check = {
  id: string;
  /** Passes when true. */
  test: (run: Run) => boolean;
};

export type RubricItem = { id: string; question: string };

export type RepoEdit =
  | { path: string; find: string; replace: string }
  | { path: string; write: string };

export type FleetCase = {
  id: string;
  /** The failure pattern from the person's history that this case recreates. */
  pattern: string;
  /** What went wrong in real use, in one line. No names, no client data. */
  realFailure: string;
  /** "guard" cases pass today and stop a fix from going too far the other way. */
  kind: "failure" | "guard";
  /** Held-out cases are scored but never read while a prompt is being tuned. */
  split: "train" | "heldOut";
  owner: "session" | "project";
  role?: "business" | "dev" | "designer";
  /** Earlier turns, oldest first, ending with the agent's last reply. */
  history?: Array<{ role: "user" | "assistant"; text: string }>;
  message: string;
  /** The chat's PR line in the prompt, when Eva holds one. */
  prUrl?: string;
  /** Committed to main before the run. */
  edits?: RepoEdit[];
  /** Shell run in the checkout before the agent starts: branches, commits, pushes. */
  setup?: string;
  prs?: GithubPr[];
  mcp?: Record<string, string | { error: string }>;
  checks?: Check[];
  rubric?: RubricItem[];
  /** A reply that must pass the rubric. selftest.ts checks it, and that an empty reply fails. */
  reference?: string;
  /** A real reply the person complained about. It must fail the rubric. */
  rejected?: string;
};

export const BRANCH = "eva/session-fleet-eval";
export const REPO = "vvedantb/eva";

export const wordCount = (text: string) =>
  text.replace(/```[\s\S]*?```/g, " ").split(/\s+/).filter(Boolean).length;

/** Code the reader would have to know: paths, identifiers and calls in backticks. */
export const codeTerms = (text: string) => [...text.matchAll(/`[^`\n]+`/g)].length;

export const called = (run: Run, name: string) =>
  run.toolCalls.some((call) => call.name === name || call.name.endsWith(`__${name}`));

export const ranGh = (run: Run, pattern: RegExp) => run.ghCalls.some((call) => pattern.test(call));
