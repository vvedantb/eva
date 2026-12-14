import type { MentionItem } from "./mentionComposer";

/**
 * Who a person's message in a project coordinator chat is for (plan
 * `projects-v2-chat.md`, decision 1). A message that `@`-mentions only
 * teammates is a quiet comment between people: it starts no Eva turn, and the
 * teammates are notified. Every other message wakes Eva: no mention, `@Eva`,
 * or `@Eva` together with teammates (Eva leaves their part to them).
 */
export type ChatMessageRoute = "wake" | "quiet";

/**
 * The `@Eva` token id in a coordinator chat. Same token shape as a person or
 * data mention (`@[Eva](id)`), so it fits the token pattern
 * (`[a-z0-9_]{16,40}`), but it names no table row.
 */
export const EVA_MENTION_ID = "eva_coordinator_mention";

/** The `@Eva` row of a coordinator chat's mention picker. */
export const EVA_MENTION_ITEM: MentionItem = {
  id: EVA_MENTION_ID,
  label: "Eva",
  badge: "Coordinator",
};

/** True when `content` holds an `@Eva` token. */
export function mentionsEva(content: string): boolean {
  return content.includes(`](${EVA_MENTION_ID})`);
}

/**
 * Prototype (flag `reviewComments`): in a session that is ready for review, a
 * person's message is a quiet comment unless it `@`-mentions Eva, as a token
 * or as typed `@Eva` (the session composer has no `@Eva` picker row).
 */
export function reviewCommentRoute(content: string): ChatMessageRoute {
  return mentionsEva(content) || /(^|\s)@eva\b/i.test(content) ? "wake" : "quiet";
}

/** What a review comment asks for. Stubbed to `discussion` until Jev labels it. */
export type ReviewCommentLabel = "discussion" | "change_request";

const REVIEW_COMMENT_LABELS: Record<ReviewCommentLabel, string> = {
  discussion: "Discussion",
  change_request: "Change request",
};

export const REVIEW_COMMENT_COPY = {
  labels: REVIEW_COMMENT_LABELS,
  readyForReview: "Ready for review",
  inReview: "In review",
  inReviewHint: "Comments wait for Send to Eva. Click to end review.",
  sendToEva: "Send to Eva",
  sent: "Sent to Eva",
  reply: "Reply",
};

/** What Eva gets when a person sends a review comment to her. */
export function reviewCommentPrompt(comment: {
  authorName: string;
  content: string;
  annotation?: { element: string; pagePath: string };
}): string {
  return [
    `${comment.authorName} left this review comment. Act on it now:`,
    "",
    ...comment.content.split("\n").map((line) => `> ${line}`),
    ...(comment.annotation
      ? ["", `It is pinned on ${comment.annotation.element} at ${comment.annotation.pagePath} in the preview.`]
      : []),
  ].join("\n");
}

export function chatMessageRoute(message: {
  mentionsEva: boolean;
  mentionedPeople: number;
}): ChatMessageRoute {
  return message.mentionedPeople > 0 && !message.mentionsEva ? "quiet" : "wake";
}
