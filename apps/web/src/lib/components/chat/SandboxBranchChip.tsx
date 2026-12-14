import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { IconGitBranch } from "@tabler/icons-react";
import {
  cn,
  toast,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vvedantb/ui";

interface SandboxBranchChipProps {
  branch: string | undefined;
  isSandboxActive: boolean;
  intendedBranch?: string;
}

/**
 * Read-only chip on the composer's under-input bar naming the branch the
 * sandbox worktree is actually checked out on right now. The daemon reports it
 * live, so this is the ground truth — not the branch Eva meant to boot on.
 */
export function SandboxBranchChip({
  branch,
  isSandboxActive,
  intendedBranch,
}: SandboxBranchChipProps) {
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  if (simpleSandboxControls || !isSandboxActive || !branch) return null;

  const isMismatched =
    intendedBranch !== undefined && intendedBranch !== branch;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`Sandbox is on branch ${branch}. Copy branch name.`}
          onClick={() => {
            void navigator.clipboard.writeText(branch).then(() => {
              toast.success("Branch name copied");
            });
          }}
          className={cn(
            "motion-press flex h-7 min-w-0 max-w-[min(140px,30vw)] items-center gap-1 rounded-md px-2 text-xs font-normal hover:bg-surface-secondary hover:text-foreground active:scale-[0.97]",
            isMismatched ? "text-warning" : "text-muted-foreground",
          )}
        >
          <IconGitBranch size={14} className="shrink-0" />
          <span className="truncate">{branch}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent>
        <span className="block">Sandbox is on {branch}</span>
        {isMismatched ? (
          <span className="block text-muted-foreground">
            Chat branch is {intendedBranch}
          </span>
        ) : null}
      </TooltipContent>
    </Tooltip>
  );
}
