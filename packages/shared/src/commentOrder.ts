import { z } from "zod";

export const COMMENT_ORDERS = ["newest", "oldest"] as const;
export type CommentOrder = (typeof COMMENT_ORDERS)[number];
export const commentOrderSchema = z.enum(COMMENT_ORDERS);

/** Each comment list's persisted order, under its own storage name. */
export const COMMENT_ORDER_KEYS = {
  replies: "replies-order",
  previewComments: "preview-comments-order",
  prSummary: "pr-summary-comment-order",
} as const;
export type CommentOrderKey =
  (typeof COMMENT_ORDER_KEYS)[keyof typeof COMMENT_ORDER_KEYS];

export const COMMENT_ORDER_COPY = {
  label: (order: CommentOrder) =>
    order === "newest" ? "Newest first" : "Oldest first",
  toggle: (order: CommentOrder) =>
    order === "newest" ? "Show oldest first" : "Show newest first",
};

export function toggledCommentOrder(order: CommentOrder): CommentOrder {
  return order === "newest" ? "oldest" : "newest";
}

/** Puts a newest-first list in `order`. */
export function inCommentOrder<T>(
  newestFirst: readonly T[],
  order: CommentOrder,
): T[] {
  return order === "newest" ? [...newestFirst] : [...newestFirst].reverse();
}
