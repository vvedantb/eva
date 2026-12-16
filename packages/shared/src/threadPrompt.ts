import type { PrState } from "./prState";

/** Most replies the prompt holds; older ones past this are counted, not shown. */
export const THREAD_PROMPT_MAX_REPLIES = 30;

/** Longest text one post keeps in the prompt; the rest is cut. */
export const THREAD_PROMPT_MAX_POST_CHARS = 2000;

/** Who wrote a thread post. `automated`: a system or agent row, not a person. */
export type ThreadPostAuthor =
  | { kind: "eva" }
  | { kind: "person"; name: string }
  | { kind: "automated" };

/** One message in a thread, with only what Eva needs to read it. */
export type ThreadPost = {
  author: ThreadPostAuthor;
  at: number;
  text: string;
  attachments: readonly string[];
};

export type ThreadWorkPr = { url: string; state: PrState };

/**
 * Work Eva did from this thread earlier. `task`: a project task the
 * coordinator created or messaged from the thread. `branch`: commits Eva made
 * on this chat's own branch while she answered in the thread.
 */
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

/** Where the thread is: the coordinator works through tasks, a session on its own branch. */
export type ThreadSurface = "session" | "coordinator";

export type ThreadPromptInput = {
  surface: ThreadSurface;
  root: ThreadPost;
  repliesBeforeAsk: readonly ThreadPost[];
  ask: ThreadPost;
  work: readonly ThreadWork[];
};

/**
 * How far a change got, from its PR: the one place a thread's earlier work
 * reads its stage, so "shipped" means the same in every rule.
 */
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

/**
 * One chat post as Eva reads it: author, UTC time, the quoted text and any
 * attachment names. Shared by the thread prompt and the quiet messages a
 * woken turn opens with (`peopleSaidBlock`). `tag` labels the post's place.
 */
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
  "- Before you act, write one line: \"Acting on: <outcome> (agreed by <names>).\"",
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

/**
 * The prompt Eva gets when a thread reply @mentions her: the root, the
 * replies in order (the newest `THREAD_PROMPT_MAX_REPLIES`), the reply that
 * asks her, any work she already did from this thread, and the rules to act
 * on the agreed outcome. Her answer lands in the same thread.
 */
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
  lines.push("", "Answer in this thread, in a few short lines.");
  return lines.join("\n");
}
