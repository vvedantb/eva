import type { PrOwnerRef } from "@eva/backend";
import { useRef, useState } from "react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@vvedantb/ui";
import { IconEye, IconGitPullRequest } from "@tabler/icons-react";
import { PrActionsSubmenus } from "@/lib/components/pr-menu/PrActionsSubmenus";
import { useOwnerPullRequests } from "@/lib/components/pr-menu/useOwnerPullRequests";
import { useViewPrsChip } from "@/lib/hooks/useViewPrsChip";
import { COMPOSER_CHIP_CLASS } from "./composerChip";

const CLOSE_DELAY_MS = 150;

/**
 * "View PRs" on the composer's chip row, behind the `viewPrsChip` flag. It
 * shows only when the chat's owner has pull requests. The menu opens when the
 * pointer rests on the chip and closes shortly after it leaves the chip and
 * the menu (submenus count as the menu, as React events cross portals). Touch
 * and keyboard still open it on tap or key press. It shows the same PR rows
 * and actions as the chat's "…" menu (`PrActionsSubmenus`).
 */
export function ViewPrsChip({ owner }: { owner: PrOwnerRef }) {
  const enabled = useViewPrsChip();
  const prs = useOwnerPullRequests(enabled ? owner : undefined);
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  if (prs.length === 0) return null;
  const watched = prs.filter((pr) => pr.watching).length;

  const cancelClose = () => window.clearTimeout(closeTimer.current);
  const openNow = () => {
    cancelClose();
    setOpen(true);
  };
  const closeSoon = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
  };

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className={COMPOSER_CHIP_CLASS}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") openNow();
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") closeSoon();
          }}
          onPointerDown={(event) => {
            if (event.pointerType === "mouse") event.preventDefault();
          }}
        >
          <IconGitPullRequest className="size-3.5 shrink-0 text-muted-foreground" />
          {prs.length === 1 ? "View PR" : "View PRs"}
          {watched > 0 ? (
            <IconEye
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-label={
                watched === 1
                  ? "Eva is watching 1 pull request"
                  : `Eva is watching ${watched} pull requests`
              }
            />
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side="top"
        onPointerEnter={openNow}
        onPointerLeave={closeSoon}
      >
        <PrActionsSubmenus variant="dropdown" prs={prs} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
