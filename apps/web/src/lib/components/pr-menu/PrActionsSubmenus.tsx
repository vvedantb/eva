import {
  isLivePrState,
  orderPrsLiveFirst,
  prWatchActionLabel,
  pullRequestsMenuLabel,
  type PrState,
} from "@eva/shared";
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  ConfirmSkipHint,
  toast,
  useRequestConfirm,
} from "@vvedantb/ui";
import type { Id } from "@eva/backend";
import {
  IconExternalLink,
  IconEye,
  IconEyeOff,
  IconGitPullRequest,
  IconGitPullRequestClosed,
  IconLink,
  IconStack2,
} from "@tabler/icons-react";
import { PrRow } from "./PrRow";
import { requestPrClose } from "./prCloseRequest";
import { preloadPrCloseDialog } from "./PrCloseDialogHost";
import { useClosePullRequest } from "./useClosePullRequest";
import { useSetPrWatch } from "./useSetPrWatch";
import { useStackNewSession } from "./useStackNewSession";

/** The fields of a `pullRequests.listForOwner` row these menus need. */
export interface PrMenuPullRequest {
  _id: Id<"pullRequests">;
  prUrl: string;
  prNumber: number;
  state: PrState;
  headBranch?: string;
  title?: string;
  repoId: Id<"githubRepos">;
  watching: boolean;
}

const INLINE_PR_LIMIT = 2;

/**
 * The PR entries of a chat's "…" menu and right-click menu: one row per pull
 * request, drawn like the stack popover's (`PrRow`). Each opens the same
 * actions as the review header's menu — View on GitHub, Copy link, Stack a new
 * session, Close without merging — so a PR can be handled without opening its
 * review first. More than `INLINE_PR_LIMIT` PRs fold into one "Pull requests
 * (N)" submenu, open and draft first, so the chat's own actions stay in view.
 */
export function PrActionsSubmenus({
  variant,
  prs,
}: {
  variant: "context" | "dropdown";
  prs: readonly PrMenuPullRequest[];
}) {
  const Sub = variant === "context" ? ContextMenuSub : DropdownMenuSub;
  const SubTrigger =
    variant === "context" ? ContextMenuSubTrigger : DropdownMenuSubTrigger;
  const SubContent =
    variant === "context" ? ContextMenuSubContent : DropdownMenuSubContent;
  const iconSize = variant === "context" ? 16 : 14;

  const rows = orderPrsLiveFirst(prs).map((pr) => (
    <Sub key={pr._id}>
      <SubTrigger className="max-w-56 items-start">
        <PrRow
          status={pr.state === "draft" ? "open" : pr.state}
          draft={pr.state === "draft"}
          title={pr.title}
          number={pr.prNumber}
          branch={undefined}
        />
      </SubTrigger>
      <SubContent>
        <PrActionItems variant={variant} pr={pr} iconSize={iconSize} />
      </SubContent>
    </Sub>
  ));

  if (prs.length <= INLINE_PR_LIMIT) return <>{rows}</>;

  return (
    <Sub>
      <SubTrigger>
        <IconGitPullRequest size={iconSize} aria-hidden />
        {pullRequestsMenuLabel(prs.length)}
      </SubTrigger>
      <SubContent>{rows}</SubContent>
    </Sub>
  );
}

function PrActionItems({
  variant,
  pr,
  iconSize,
}: {
  variant: "context" | "dropdown";
  pr: PrMenuPullRequest;
  iconSize: number;
}) {
  const Item = variant === "context" ? ContextMenuItem : DropdownMenuItem;
  const Separator =
    variant === "context" ? ContextMenuSeparator : DropdownMenuSeparator;
  const { request: requestConfirm } = useRequestConfirm();
  const { close } = useClosePullRequest();
  const { canStack, stack } = useStackNewSession();
  const setPrWatch = useSetPrWatch();
  const live = isLivePrState(pr.state);
  const headRef = pr.headBranch;
  const target = { repoId: pr.repoId, prNumber: pr.prNumber };

  return (
    <>
      <Item asChild>
        <a href={pr.prUrl} target="_blank" rel="noopener noreferrer">
          <IconExternalLink size={iconSize} aria-hidden />
          View on GitHub
        </a>
      </Item>
      <Item
        onSelect={() => {
          void navigator.clipboard
            .writeText(pr.prUrl)
            .then(() => toast.success("Link copied"))
            .catch(() => toast.error("Couldn't copy the link"));
        }}
      >
        <IconLink size={iconSize} aria-hidden />
        Copy link
      </Item>
      {live || pr.watching ? (
        <Item onSelect={() => setPrWatch(pr._id, !pr.watching)}>
          {pr.watching ? (
            <IconEyeOff size={iconSize} aria-hidden />
          ) : (
            <IconEye size={iconSize} aria-hidden />
          )}
          {prWatchActionLabel(pr.watching)}
        </Item>
      ) : null}
      {live && headRef !== undefined && canStack(pr.repoId) ? (
        <Item
          onSelect={() =>
            stack({ repoId: pr.repoId, prNumber: pr.prNumber, headRef })
          }
        >
          <IconStack2 size={iconSize} aria-hidden />
          Stack a new session
        </Item>
      ) : null}
      {live ? (
        <>
          <Separator />
          <Item
            className="text-destructive"
            onPointerEnter={preloadPrCloseDialog}
            onFocus={preloadPrCloseDialog}
            onSelect={() =>
              requestConfirm(
                () => requestPrClose(target),
                () => {
                  void close(target);
                },
              )
            }
          >
            <IconGitPullRequestClosed size={iconSize} aria-hidden />
            Close without merging
            <ConfirmSkipHint />
          </Item>
        </>
      ) : null}
    </>
  );
}
