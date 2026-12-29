import type { api, Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import {
  cn,
  Button,
  Card,
  CardContent,
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@vvedantb/ui";
import { IconDots, IconGitBranch, IconTrash, IconPencil } from "@vvedantb/ui/icons";
import { RepoLogo } from "@/lib/components/RepoLogo";
import { RepoLabelPopover } from "@/lib/components/RepoLabelPopover";
import { useRenamePopover } from "@/lib/components/rename/RenamePopover";
import { appLeafName, repoDisplayLabel } from "@/lib/utils/repoGrouping";
import { TeamRepoCardMenuItems } from "./TeamRepoCardMenuItems";
import { CARD_KEBAB_CLASS } from "@/lib/components/ui/cardKebab";

type Repo = FunctionReturnType<typeof api.githubRepos.listByTeam>[number];

export function TeamRepoCard({
  repo,
  teamId,
  isOwner,
  onRemove,
}: {
  repo: Repo;
  teamId: Id<"teams">;
  isOwner: boolean;
  onRemove: (repoId: Id<"githubRepos">) => void;
}) {
  const rename = useRenamePopover();
  const menuProps = {
    isOwner,
    onRename: rename.request,
    onRemove: () => onRemove(repo._id),
  };

  return (
    <>
      <ContextMenu>
        <RepoLabelPopover
          rename={rename}
          repoId={repo._id}
          label={repo.label}
          fallbackName={appLeafName(repo)}
          teamId={teamId}
        >
          <ContextMenuTrigger asChild>
            <Card>
              <CardContent className="flex items-center justify-between p-3 sm:p-4">
                <div className="flex min-w-0 items-center gap-2">
                  <RepoLogo
                    logoUrl={repo.logoUrl}
                    size={28}
                    fallback={
                      <IconGitBranch
                        size={28}
                        className="text-muted-foreground"
                      />
                    }
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {repoDisplayLabel(repo)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {repo.owner}/{repo.name}
                    </p>
                  </div>
                </div>
                {isOwner && (
                  <div className="hidden max-sm:shrink-0 items-center gap-1 sm:flex">
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Rename"
                      onClick={rename.show}
                    >
                      <IconPencil size={14} />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Remove from team"
                      onClick={() => onRemove(repo._id)}
                    >
                      <IconTrash size={14} />
                    </Button>
                  </div>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Repository actions"
                      onClick={(e) => e.stopPropagation()}
                      className={cn("relative max-sm:shrink-0", CARD_KEBAB_CLASS)}
                    >
                      <IconDots className="size-3.5" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    onClick={(e) => e.stopPropagation()}
                    onCloseAutoFocus={rename.onMenuCloseAutoFocus}
                  >
                    <TeamRepoCardMenuItems variant="dropdown" {...menuProps} />
                  </DropdownMenuContent>
                </DropdownMenu>
              </CardContent>
            </Card>
          </ContextMenuTrigger>
        </RepoLabelPopover>
        <ContextMenuContent
          onClick={(e) => e.stopPropagation()}
          onCloseAutoFocus={rename.onMenuCloseAutoFocus}
        >
          <TeamRepoCardMenuItems variant="context" {...menuProps} />
        </ContextMenuContent>
      </ContextMenu>
    </>
  );
}
