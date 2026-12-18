import type { ReviewTab } from "@/lib/search-params";

export const REVIEW_TAB_ORDER: readonly ReviewTab[] = [
  "summary",
  "timeline",
  "diffs",
  "prs",
];

export const SINGLE_PR_REVIEW_TABS: readonly ReviewTab[] =
  REVIEW_TAB_ORDER.filter((tab) => tab !== "prs");

export const REVIEW_TAB_LABEL: Record<ReviewTab, string> = {
  summary: "Summary",
  timeline: "Timeline",
  diffs: "Code",
  prs: "Pull requests",
};
