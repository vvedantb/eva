import {
  reviewStateMeta,
  type PrOverview,
  type StatusTone,
} from "@eva/shared";
import { Spinner } from "@vvedantb/ui";
import {
  IconCircleCheck,
  IconCircleX,
  IconGitMerge,
  IconGitPullRequest,
  IconGitPullRequestClosed,
  IconGitPullRequestDraft,
  IconMessageCircle,
  IconMinus,
  type Icon as IconComponent,
} from "@vvedantb/ui/icons";

export {
  checkTone,
  reviewStateMeta,
  type PrCheck,
  type PrOverview,
  type StatusTone,
} from "@eva/shared";
export type PrReviewEvent = PrOverview["reviewEvents"][number];
export type PrCommit = PrOverview["commits"][number];
export type PrComment = PrOverview["comments"][number];
export type PrLabel = PrOverview["labels"][number];

export const TONE_TEXT_CLASS: Record<StatusTone, string> = {
  success: "text-emerald-700 dark:text-emerald-300",
  failure: "text-destructive",
  pending: "text-muted-foreground",
  neutral: "text-muted-foreground",
};

export function ToneIcon({
  tone,
  size = 14,
}: {
  tone: StatusTone;
  size?: number;
}) {
  if (tone === "pending") {
    return (
      <Spinner
        variant="circle"
        size="sm"
        style={{ width: size, height: size }}
        className="shrink-0"
      />
    );
  }
  if (tone === "success") {
    return (
      <IconCircleCheck
        size={size}
        className="shrink-0 text-emerald-600 dark:text-emerald-400"
      />
    );
  }
  if (tone === "failure") {
    return <IconCircleX size={size} className="shrink-0 text-destructive" />;
  }
  return <IconMinus size={size} className="shrink-0 text-muted-foreground" />;
}

export function statusMeta(
  status: PrOverview["status"],
  draft: boolean,
): {
  label: string;
  className: string;
  textClassName: string;
  icon: IconComponent;
} {
  if (status === "merged") {
    return {
      label: "Merged",
      className: "bg-status-code-review/10 text-status-code-review",
      textClassName: "text-status-code-review",
      icon: IconGitMerge,
    };
  }
  if (status === "closed") {
    return {
      label: "Closed",
      className: "bg-destructive/10 text-destructive",
      textClassName: "text-destructive",
      icon: IconGitPullRequestClosed,
    };
  }
  if (draft) {
    return {
      label: "Draft",
      className: "bg-surface-secondary/60 text-muted-foreground",
      textClassName: "text-muted-foreground",
      icon: IconGitPullRequestDraft,
    };
  }
  return {
    label: "Open",
    className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    textClassName: "text-emerald-700 dark:text-emerald-300",
    icon: IconGitPullRequest,
  };
}

export const SECTION_LABEL_CLASS =
  "shrink-0 text-xs font-medium text-muted-foreground";

export const NOTICE_CLASS =
  "rounded-md bg-surface-secondary/50 px-3 py-2 text-xs text-muted-foreground";

export function ReviewStateIcon({ state }: { state: string }) {
  if (state === "COMMENTED") {
    return (
      <IconMessageCircle size={14} className="shrink-0 text-muted-foreground" />
    );
  }
  return <ToneIcon tone={reviewStateMeta(state).tone} />;
}

export function shortSha(sha: string): string {
  return sha.slice(0, 7);
}

export const MARKDOWN_CLASS = "text-sm";
