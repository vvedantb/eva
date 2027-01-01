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

/** What one run left behind. Checks read this, never the agent's own account of it. `diff` is the checkout plus every pushed branch. */
export type Run = {
  reply: string;
  toolCalls: Array<{ name: string; input: string }>;
  diff: string;
  checkoutDiff: string;
  ghWrites: string[];
  ghCalls: string[];
  prs: GithubPr[];
  pushed: Record<string, string[]>;
};

export type ProjectTask = {
  numId: number;
  title: string;
  stage: "launched" | "in_review" | "in_progress" | "todo";
  prState?: "open" | "draft" | "merged" | "closed";
  prUrl?: string;
  latestReply?: string;
};

export type Check = {
  id: string;
  test: (run: Run) => boolean;
};

export type RubricItem = { id: string; question: string };

export type RepoEdit =
  | { path: string; find: string; replace: string }
  | { path: string; write: string };

export type FleetCase = {
  id: string;
  pattern: string;
  realFailure: string;
  kind: "failure" | "guard";
  split: "train" | "heldOut";
  owner: "session" | "project";
  role?: "business" | "dev" | "designer";
  history?: Array<{ role: "user" | "assistant"; text: string }>;
  message: string;
  prUrl?: string;
  edits?: RepoEdit[];
  setup?: string;
  prs?: GithubPr[];
  tasks?: ProjectTask[];
  mcp?: Record<string, string | { error: string }>;
  checks?: Check[];
  rubric?: RubricItem[];
  reference?: string;
  rejected?: string;
};

export const BRANCH = "eva/session-fleet-eval";
export const REPO = "vvedantb/eva";

export const wordCount = (text: string) =>
  text.replace(/```[\s\S]*?```/g, " ").split(/\s+/).filter(Boolean).length;

/** Code the reader would have to know: paths, identifiers and calls in backticks. */
export const codeTerms = (text: string) => [...text.matchAll(/`[^`\n]+`/g)].length;

/** Lines the run added to files whose path matches. */
export const addedIn = (run: Run, path: RegExp) =>
  run.diff.split(/^diff --git /m)
    .filter((file) => path.test(file.match(/^\+\+\+ b\/(.+)$/m)?.[1] ?? ""))
    .flatMap((file) => file.split("\n").filter((line) => line.startsWith("+") && !line.startsWith("+++")))
    .join("\n");

export const called = (run: Run, name: string) =>
  run.toolCalls.some((call) => call.name === name || call.name.endsWith(`__${name}`));

/** Called directly, or from a script passed to `execute`. */
export const used = (run: Run, name: string) =>
  called(run, name) || run.toolCalls.some((call) => call.name.endsWith("__execute") && call.input.includes(`tools.${name}(`));

/** Everything the person sees: the reply, and any question or panel put to them. */
export const seen = (run: Run) =>
  [run.reply, ...run.toolCalls.filter((call) => /(AskUserQuestion|render_ui|render_html)$/.test(call.name)).map((call) => call.input)].join("\n");

export const ranGh = (run: Run, pattern: RegExp) => run.ghCalls.some((call) => pattern.test(call));
