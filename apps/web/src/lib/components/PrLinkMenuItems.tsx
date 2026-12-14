import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import type { PrState } from "@eva/shared";
import type { ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type PrOwnerRef } from "@eva/backend";
import {
  DropdownMenuItem,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  Spinner,
} from "@vvedantb/ui";
import { IconBrandVercel, IconGitPullRequest } from "@tabler/icons-react";
import { useViewVercelDeployment } from "@/lib/hooks/useViewVercelDeployment";
import { prStateIconClass } from "./prStateIconClass";
import { PrActionsSubmenus } from "./pr-menu/PrActionsSubmenus";

interface PrLinkMenuItemsArgs {
  createPr?: { enabled: boolean; isCreating: boolean; onCreate: () => void };
  prUrl: string | undefined;
  prState?: PrState;
  owner?: PrOwnerRef;
  hasDeployment: boolean;
}

/**
 * The Create PR / View PR(s) / View Preview block of the "More" dropdown, shared
 * by the quick-task footer and header and the project header. Simple view
 * hides git/PR plumbing here, so the surfaces cannot
 * drift apart. Returning `hasItems` lets callers keep their own separator
 * logic around the block.
 */
export function usePrLinkMenuItems(args: PrLinkMenuItemsArgs): {
  hasItems: boolean;
  items: ReactNode;
} {
  const hideGitDetails = useSimpleViewPart("gitDetails");
  const viewVercelDeployment = useViewVercelDeployment();
  const ownerPrs = useQuery(
    api.pullRequests.listForOwner,
    args.owner !== undefined && !hideGitDetails ? { owner: args.owner } : "skip",
  );
  const hasPrRows = ownerPrs !== undefined && ownerPrs.length > 0;
  const showCreatePr = !hideGitDetails && Boolean(args.createPr?.enabled);
  const showViewPr = !hideGitDetails && (args.prUrl !== undefined || hasPrRows);
  const showViewPreview =
    !hideGitDetails && viewVercelDeployment && args.hasDeployment;
  const hasItems = showCreatePr || showViewPr || showViewPreview;
  const createPr = args.createPr;

  return {
    hasItems,
    items: (
      <>
        {showCreatePr && createPr ? (
          <DropdownMenuItem
            onClick={createPr.onCreate}
            disabled={createPr.isCreating}
          >
            {createPr.isCreating ? (
              <Spinner variant="circle" size="sm" className="size-3.5" />
            ) : (
              <IconGitPullRequest size={14} />
            )}
            Create PR
          </DropdownMenuItem>
        ) : null}
        {showViewPr && hasPrRows ? (
          <PrActionsSubmenus variant="dropdown" prs={ownerPrs} />
        ) : null}
        {showViewPr && !hasPrRows && args.prUrl !== undefined ? (
          <DropdownMenuItem asChild>
            <a href={args.prUrl} target="_blank" rel="noopener noreferrer">
              <IconGitPullRequest
                size={14}
                className={
                  args.prState === undefined
                    ? undefined
                    : prStateIconClass(args.prState)
                }
              />
              View PR
            </a>
          </DropdownMenuItem>
        ) : null}
        {showViewPreview ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <div>
                <DropdownMenuItem disabled>
                  <IconBrandVercel size={14} />
                  View Preview
                </DropdownMenuItem>
              </div>
            </TooltipTrigger>
            <TooltipContent>
              Please start sandbox and view changes through the preview tab
              there instead
            </TooltipContent>
          </Tooltip>
        ) : null}
      </>
    ),
  };
}
