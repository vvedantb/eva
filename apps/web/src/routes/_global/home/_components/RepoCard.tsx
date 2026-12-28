import { Link } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { patchLoadedQuery } from "@vvedantb/server";
import { m } from "motion/react";
import { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { repoHref } from "@/lib/utils/repoUrl";
import { RepoLogo } from "@/lib/components/RepoLogo";
import { RepoLabelPopover } from "@/lib/components/RepoLabelPopover";
import { useRenamePopover } from "@/lib/components/rename/RenamePopover";
import { appLeafName, repoDisplayLabel } from "@/lib/utils/repoGrouping";
import { catchMutationError } from "@/lib/utils/mutationToast";
import {
  cn,
  Card,
  CardContent,
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  tokenTransition,
  staggerDelay,
} from "@vvedantb/ui";
import { IconBrandGithub, IconDots, IconPlugConnectedX } from "@vvedantb/ui/icons";
import { RepoCardMenuItems } from "./RepoCardMenuItems";
import { CARD_KEBAB_CLASS } from "@/lib/components/ui/cardKebab";

export type Repo = FunctionReturnType<typeof api.githubRepos.list>[number];

export function RepoCard({
  repo,
  index,
}: {
  repo: Repo;
  index: number;
}) {
  const rename = useRenamePopover();
  const toggleHidden = useMutation(
    api.githubRepos.toggleHidden,
  ).withOptimisticUpdate((localStore, args) => {
    if (!args.hidden) return;
    patchLoadedQuery(localStore, api.githubRepos.list, {}, (repos) =>
      repos.filter((r) => r._id !== args.repoId),
    );
  });
  const menuProps = {
    onRename: rename.request,
    onHide: () =>
      void catchMutationError(
        toggleHidden({ repoId: repo._id, hidden: true }),
        "Couldn't hide codebase",
        "repo-hide",
      ),
  };

  return (
    <m.div
      key={repo._id}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 10 }}
      transition={{ ...tokenTransition.base, delay: staggerDelay(index) }}
    >
      <ContextMenu>
        <RepoLabelPopover
          rename={rename}
          repoId={repo._id}
          label={repo.label}
          fallbackName={appLeafName(repo)}
        >
          <ContextMenuTrigger asChild>
            <div className="group/card relative">
              <Link
                to={repoHref(repo.owner, repo.name, repo.rootDirectory)}
                className="block rounded-surface focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/35"
              >
                <Card className="motion-emphasized ui-surface-interactive cursor-pointer">
                  <CardContent className="flex items-center gap-3 p-4 max-sm:pr-10">
                    <RepoLogo
                      logoUrl={repo.logoUrl}
                      size={28}
                      fallback={
                        <IconBrandGithub
                          size={28}
                          className={
                            repo.connected === false
                              ? "text-destructive/60"
                              : "text-muted-foreground"
                          }
                        />
                      }
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {repoDisplayLabel(repo)}
                      </p>
                    </div>
                    {repo.connected === false && (
                      <div className="flex max-sm:shrink-0 items-center gap-1 rounded-md bg-destructive/10 px-1.5 py-0.5 text-destructive">
                        <IconPlugConnectedX size={11} />
                        <span className="text-2xs font-medium">Disconnected</span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Repository actions"
                    onClick={(e) => e.stopPropagation()}
                    className={cn(
                      "absolute right-1.5 top-1/2 z-2 -translate-y-1/2",
                      CARD_KEBAB_CLASS,
                    )}
                  >
                    <IconDots className="size-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  onClick={(e) => e.stopPropagation()}
                  onCloseAutoFocus={rename.onMenuCloseAutoFocus}
                >
                  <RepoCardMenuItems variant="dropdown" {...menuProps} />
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </ContextMenuTrigger>
        </RepoLabelPopover>
        <ContextMenuContent
          onClick={(e) => e.stopPropagation()}
          onCloseAutoFocus={rename.onMenuCloseAutoFocus}
        >
          <RepoCardMenuItems variant="context" {...menuProps} />
        </ContextMenuContent>
      </ContextMenu>
    </m.div>
  );
}
