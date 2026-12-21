import type { PrState } from "./prState";

export const THREAD_PROMPT_MAX_REPLIES = 30;

export const THREAD_PROMPT_MAX_POST_CHARS = 2000;

/** How Eva writes a chat or thread reply: short and human, like a teammate. */
export const SHORT_REPLY_RULE =
  'Reply like a teammate in chat: one or two short sentences, plain words, outcome first. Leave out headings, preamble, the restated ask, details nobody asked about, what you did not do ("I have not changed any code"), promises to report back, and offered follow-ups unless needed. Do not @mention the person you answer.';

export type ThreadPostAuthor =
  | { kind: "eva" }
  | { kind: "person"; name: string }
  | { kind: "automated" };

export type ThreadPost = {
  author: ThreadPostAuthor;
  at: number;
  text: string;
  attachments: readonly string[];
};

export type ThreadWorkPr = { url: string; state: PrState };

export type ThreadWork =
  | {
      kind: "task";
      ref: string;
      title: string;
      status: string;
      summary: string;
      pr: ThreadWorkPr | null;
    }
  | { kind: "branch"; commits: readonly string[]; pr: ThreadWorkPr | null };

export type ThreadSurface = "session" | "coordinator";

export type ThreadPromptInput = {
  surface: ThreadSurface;
  root: ThreadPost;
  repliesBeforeAsk: readonly ThreadPost[];
  ask: ThreadPost;
  work: readonly ThreadWork[];
};

export type ThreadWorkStage = "shipped" | "in review" | "dropped" | "in progress";

export function threadWorkStage(pr: ThreadWorkPr | null): ThreadWorkStage {
  switch (pr?.state) {
    case "merged":
      return "shipped";
    case "open":
    case "draft":
      return "in review";
    case "closed":
      return "dropped";
    case undefined:
      return "in progress";
  }
}

function authorLabel(author: ThreadPostAuthor): string {
  switch (author.kind) {
    case "eva":
      return "Eva (you)";
    case "person":
      return author.name;
    case "automated":
      return "Automated message";
  }
}

function postTime(at: number): string {
  return `${new Date(at).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function clip(text: string): string {
  const trimmed = text.trim();
  return trimmed.length <= THREAD_PROMPT_MAX_POST_CHARS
    ? trimmed
    : `${trimmed.slice(0, THREAD_PROMPT_MAX_POST_CHARS)}… (cut)`;
}

export function renderChatPost(post: ThreadPost, tag?: string): string {
  const label = `${authorLabel(post.author)}, ${postTime(post.at)}:`;
  const head = tag === undefined ? label : `[${tag}] ${label}`;
  const body = clip(post.text)
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  const files =
    post.attachments.length > 0
      ? `\n> Attachments: ${post.attachments.join(", ")}`
      : "";
  return `${head}\n${body}${files}`;
}

function renderWork(work: ThreadWork): string {
  const pr = work.pr ? ` PR: ${work.pr.url} (${work.pr.state}).` : " No PR yet.";
  const stage = threadWorkStage(work.pr);
  if (work.kind === "branch") {
    return `- This chat's branch, ${stage}: commits ${work.commits.join(", ")}.${pr}`;
  }
  const summary = work.summary ? ` What it changes: ${work.summary}` : "";
  return `- Task ${work.ref} "${work.title}", ${stage} (task status ${work.status}).${pr}${summary}`;
}

const AGREEMENT_RULES = [
  "How to act on this thread:",
  "- First read what the post that asks you wants. When it asks a question or for your view (\"thoughts?\", \"what do you think?\"), answer with your opinion in this thread. Then do not create or message tasks, change code or revert anything.",
  "- Act only when the thread asks you to do something. Then follow the rules below.",
  "- Read every post. Act on what the people agreed most recently, not on what the root message asked.",
  "- When you act, say what you are doing and, when several people agreed, whose call it follows, in the same sentence: \"Removing the filter line, as Sam and Ann agreed.\"",
  "- If there is no clear agreement, or people still disagree, do not act. Ask in this thread: name the people (@Name) and say what each one wants.",
  "- When you change code, end your answer with the commit you pushed. Leave the thread open: the person who raised it resolves it.",
] as const;

function revertRules(surface: ThreadSurface): readonly string[] {
  const how =
    surface === "coordinator"
      ? "message the task that made the change with send_chat_message and ask it to revert (a merged task reopens on a new branch). Create a new task only when that task cannot take it."
      : "revert those commits on this branch (git revert), push, and say which commits you reverted.";
  return [
    "If people disagree with a change you already made:",
    "- If a post disagrees with a change listed above, name the change and who disagrees.",
    `- When the people agree to undo it, ${how}`,
    "- When they do not agree yet, ask in this thread instead.",
  ];
}

export function threadPrompt(input: ThreadPromptInput): string {
  const skipped = Math.max(0, input.repliesBeforeAsk.length - THREAD_PROMPT_MAX_REPLIES);
  const shown = input.repliesBeforeAsk.slice(skipped);
  const who = input.root.author.kind === "eva" ? "your message" : "a message";
  const lines: string[] = [
    `Someone @mentioned you in a reply thread on ${who}. The whole thread, oldest first:`,
    "",
    renderChatPost(input.root, "root"),
  ];
  if (skipped > 0) {
    const noun = skipped === 1 ? "reply" : "replies";
    lines.push("", `(${skipped} earlier ${noun} not shown)`);
  }
  shown.forEach((post, index) => {
    lines.push("", renderChatPost(post, `reply ${skipped + index + 1}`));
  });
  lines.push("", renderChatPost(input.ask, "asks you"));
  if (input.work.length > 0) {
    lines.push(
      "",
      "Changes you already made from this thread:",
      ...input.work.map(renderWork),
    );
  }
  lines.push("", ...AGREEMENT_RULES);
  if (input.work.length > 0) lines.push("", ...revertRules(input.surface));
  lines.push("", SHORT_REPLY_RULE);
  return lines.join("\n");
}
