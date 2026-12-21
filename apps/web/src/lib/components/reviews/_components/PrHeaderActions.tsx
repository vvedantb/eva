import { useState } from "react";
import type { Id } from "@eva/backend";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  CrossfadeIcon,
  Spinner,
  toast,
  ConfirmSkipHint,
  useRequestConfirm,
} from "@vvedantb/ui";
import {
  IconDots,
  IconExternalLink,
  IconGitPullRequestClosed,
  IconLink,
  IconRefresh,
  IconStack2,
} from "@tabler/icons-react";
import { PrCloseDialog } from "./PrCloseDialog";
import { PrPrimaryAction } from "./PrPrimaryAction";
import type { PrOverview } from "./prOverviewMeta";
import { useClosePullRequest } from "@/lib/components/pr-menu/useClosePullRequest";
import { useStackNewSession } from "@/lib/components/pr-menu/useStackNewSession";

export function PrHeaderActions({
  repoId,
  overview,
  refreshing,
  onRefresh,
  onChanged,
}: {
  repoId: Id<"githubRepos">;
  overview: PrOverview;
  refreshing: boolean;
  onRefresh: () => void;
  onChanged: () => void;
}) {
  const { close: closePullRequest, closing } = useClosePullRequest();
  const [confirmingClose, setConfirmingClose] = useState(false);
  const { request: requestConfirm } = useRequestConfirm();
  const { stack } = useStackNewSession();

  const stackNewSession = () =>
    stack({ repoId, prNumber: overview.number, headRef: overview.headRef });

  const close = async () => {
    const closed = await closePullRequest({ repoId, prNumber: overview.number });
    if (!closed) return;
    setConfirmingClose(false);
    onChanged();
  };

  const copyLink = () => {
    void navigator.clipboard
      .writeText(overview.htmlUrl)
      .then(() => toast.success("Link copied"))
      .catch(() => toast.error("Couldn't copy the link"));
  };

  return (
    <div className="flex shrink-0 items-center gap-1">
      <PrPrimaryAction repoId={repoId} overview={overview} onDone={onChanged} />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={
              refreshing
                ? "Refreshing pull request"
                : "More pull request actions"
            }
          >
            <CrossfadeIcon
              show={refreshing || closing}
              trueKey="loading"
              falseKey="idle"
              variant="soft"
              className="relative flex size-4 items-center justify-center"
              whenTrue={<Spinner size="sm" />}
              whenFalse={<IconDots size={16} aria-hidden />}
            />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onRefresh} disabled={refreshing}>
            <IconRefresh size={14} aria-hidden />
            Refresh
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={copyLink}>
            <IconLink size={14} aria-hidden />
            Copy link
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a
              href={overview.htmlUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <IconExternalLink size={14} aria-hidden />
              View on GitHub
            </a>
          </DropdownMenuItem>
          {overview.status === "open" ? (
            <>
              <DropdownMenuItem onSelect={stackNewSession}>
                <IconStack2 size={14} aria-hidden />
                Stack a new session
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive"
                disabled={closing}
                onSelect={() =>
                  requestConfirm(
                    () => setConfirmingClose(true),
                    () => {
                      void close();
                    },
                  )
                }
              >
                <IconGitPullRequestClosed size={14} aria-hidden />
                Close without merging
                <ConfirmSkipHint />
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <PrCloseDialog
        prNumber={overview.number}
        open={confirmingClose}
        onOpenChange={setConfirmingClose}
        onConfirm={() => void close()}
        closing={closing}
      />
    </div>
  );
}
