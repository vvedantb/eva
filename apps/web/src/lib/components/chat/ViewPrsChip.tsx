import type { PrOwnerRef } from "@eva/backend";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@vvedantb/ui";
import { IconGitPullRequest } from "@tabler/icons-react";
import { PrActionsSubmenus } from "@/lib/components/pr-menu/PrActionsSubmenus";
import { useOwnerPullRequests } from "@/lib/components/pr-menu/useOwnerPullRequests";
import { useViewPrsChip } from "@/lib/hooks/useViewPrsChip";
import { COMPOSER_CHIP_CLASS } from "./composerChip";

/**
 * "View PRs" on the composer's chip row, behind the `viewPrsChip` flag. It
 * shows only when the chat's owner has pull requests. On hover-capable
 * devices it fades in when the pointer is over the composer (`group/composer`
 * in `ChatComposer`), and stays while focused or open. Touch devices always
 * show it. It opens the same PR
 * rows and actions as the chat's "…" menu (`PrActionsSubmenus`).
 */
export function ViewPrsChip({ owner }: { owner: PrOwnerRef }) {
  const enabled = useViewPrsChip();
  const prs = useOwnerPullRequests(enabled ? owner : undefined);
  if (prs.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className={`${COMPOSER_CHIP_CLASS} transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/composer:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100 [@media(hover:hover)]:data-[state=open]:opacity-100`}
        >
          <IconGitPullRequest className="size-3.5 shrink-0 text-muted-foreground" />
          {prs.length === 1 ? "View PR" : "View PRs"}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top">
        <PrActionsSubmenus variant="dropdown" prs={prs} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
