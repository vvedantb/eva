import { useMutation } from "convex/react";
import { patchLoadedQuery } from "@vvedantb/server";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  SettingsEmptyState,
  ListEnter,
} from "@vvedantb/ui";
import { IconPlus, IconFolder } from "@vvedantb/ui/icons";
import { TeamRepoCard } from "./TeamRepoCard";
import { AppLogo } from "@/lib/components/AppLogo";
import { repoDisplayLabel } from "@/lib/utils/repoGrouping";
import { catchMutationError } from "@/lib/utils/mutationToast";

type Repo = FunctionReturnType<typeof api.githubRepos.listByTeam>[number];

interface TeamReposTabProps {
  teamId: Id<"teams">;
  repos: Array<Repo>;
  allRepos: Array<Repo>;
  isOwner: boolean;
}

export function TeamReposTab({
  teamId,
  repos,
  allRepos,
  isOwner,
}: TeamReposTabProps) {
  const assignRepo = useMutation(
    api.githubRepos.assignToTeam,
  ).withOptimisticUpdate((localStore, args) => {
    const currentTeamRepos = localStore.getQuery(api.githubRepos.listByTeam, {
      teamId: args.teamId,
    });
    const currentAllRepos = localStore.getQuery(api.githubRepos.list, {
      includeHidden: true,
    });
    const assignedRepo = currentAllRepos?.find((r) => r._id === args.repoId);
    if (currentTeamRepos !== undefined && assignedRepo) {
      localStore.setQuery(api.githubRepos.listByTeam, { teamId: args.teamId }, [
        ...currentTeamRepos,
        { ...assignedRepo, teamId: args.teamId },
      ]);
    }
    if (currentAllRepos !== undefined) {
      localStore.setQuery(
        api.githubRepos.list,
        { includeHidden: true },
        currentAllRepos.map((r) =>
          r._id === args.repoId ? { ...r, teamId: args.teamId } : r,
        ),
      );
    }
  });
  const removeRepo = useMutation(
    api.githubRepos.removeFromTeam,
  ).withOptimisticUpdate((localStore, args) => {
    patchLoadedQuery(
      localStore,
      api.githubRepos.listByTeam,
      { teamId: args.teamId },
      (repos) => repos.filter((repo) => repo._id !== args.repoId),
    );
    patchLoadedQuery(
      localStore,
      api.githubRepos.list,
      { includeHidden: true },
      (repos) =>
        repos.map((r) =>
          r._id === args.repoId ? { ...r, teamId: undefined } : r,
        ),
    );
  });

  const availableRepos = allRepos.filter((r) => r.teamId !== teamId);

  return (
    <>
      <div className="mb-4 flex justify-end">
        {isOwner && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm">
                <IconPlus size={16} className="mr-1.5" />
                Add Repository
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto [scrollbar-gutter:stable]">
              {availableRepos.length === 0 ? (
                <DropdownMenuItem disabled>
                  No unassigned codebases
                </DropdownMenuItem>
              ) : (
                availableRepos.map((repo) => (
                  <DropdownMenuItem
                    key={repo._id}
                    onSelect={() =>
                      void catchMutationError(
                        assignRepo({ teamId, repoId: repo._id }),
                        "Couldn't add repository",
                        "team-repo-add",
                      )
                    }
                  >
                    <AppLogo repo={repo} size={16} />
                    {repoDisplayLabel(repo)}
                    <span className="ml-auto pl-4 text-xs text-muted-foreground">
                      {repo.owner}/{repo.name}
                    </span>
                  </DropdownMenuItem>
                ))
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="space-y-2">
        {repos.length === 0 ? (
          <div className="rounded-surface bg-card">
            <SettingsEmptyState
              icon={IconFolder}
              title="No codebases yet"
              description="Assign a repository to this team."
            />
          </div>
        ) : (
          repos.map((repo, index) => (
            <ListEnter key={repo._id} index={index}>
              <TeamRepoCard
                repo={repo}
                teamId={teamId}
                isOwner={isOwner}
                onRemove={(repoId) =>
                  void catchMutationError(
                    removeRepo({ teamId, repoId }),
                    "Couldn't remove repository",
                    "team-repo-remove",
                  )
                }
              />
            </ListEnter>
          ))
        )}
      </div>
    </>
  );
}
