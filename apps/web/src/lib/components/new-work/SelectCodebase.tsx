import type { ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import {
  Card,
  CardContent,
  CenteredSpinner,
  EmptyState,
  ListEnter,
  cn,
} from "@vvedantb/ui";
import { IconBrandGithub, IconDeviceLaptop, IconTerminal2 } from "@vvedantb/ui/icons";
import { RepoLogo } from "@/lib/components/RepoLogo";
import { repoDisplayLabel } from "@/lib/utils/repoGrouping";
import { useComputerApps } from "@eva/shared/computerApps";
import { useNewWork } from "./useNewWork";

function CodebaseCard({
  logo,
  title,
  detail,
  disabled,
  onOpen,
}: {
  logo: ReactNode;
  title: string;
  detail?: string | null;
  disabled?: boolean;
  onOpen: () => void;
}) {
  return (
    // design-check-ignore-next-line — a two-line codebase card; Button forces one line
    <button
      type="button"
      disabled={disabled}
      onClick={onOpen}
      className="block w-full rounded-surface text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/35 disabled:opacity-50"
    >
      <Card
        className={cn(
          !disabled && "motion-emphasized ui-surface-interactive cursor-pointer",
        )}
      >
        <CardContent className="flex items-center gap-3 p-4">
          {logo}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">
              {title}
            </p>
            {detail ? (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {detail}
              </p>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </button>
  );
}

/**
 * `/sessions` with no session open: "Select a codebase", one card per app and one per
 * computer of the person. A card opens the New dialog on that choice.
 */
export function SelectCodebase({ children }: { children?: ReactNode }) {
  const repos = useQuery(api.githubRepos.list, {});
  const computers = useComputerApps();
  const newWork = useNewWork();
  return (
    <div className="flex h-full min-h-0 flex-1 items-center justify-center p-4 sm:p-6">
      <div className="flex w-full max-w-md flex-col gap-6">
        <div>
          <h1 className="mb-4 text-lg font-medium tracking-tight text-foreground">
            Select a codebase
          </h1>
          {repos === undefined ? (
            <CenteredSpinner label="Loading codebases" />
          ) : repos.length === 0 && computers.length === 0 ? (
            <EmptyState.Root>
              <EmptyState.Icon icon={IconTerminal2} size={28} />
              <EmptyState.Title>No codebases yet</EmptyState.Title>
              <EmptyState.Description>
                Connect a repository to start a session.
              </EmptyState.Description>
            </EmptyState.Root>
          ) : (
            <div className="space-y-2">
              {repos.map((repo, index) => (
                <ListEnter key={repo._id} index={index}>
                  <CodebaseCard
                    logo={
                      <RepoLogo
                        logoUrl={repo.logoUrl}
                        size={28}
                        fallback={
                          <IconBrandGithub
                            size={28}
                            className="text-muted-foreground"
                          />
                        }
                      />
                    }
                    title={repoDisplayLabel(repo)}
                    detail={`${repo.owner}/${repo.name}`}
                    onOpen={() => newWork.open({ repoId: repo._id })}
                  />
                </ListEnter>
              ))}
              {computers.map((computer, index) => (
                <ListEnter key={computer.repoId} index={repos.length + index}>
                  <CodebaseCard
                    logo={
                      <IconDeviceLaptop
                        size={28}
                        className="text-muted-foreground"
                      />
                    }
                    title={computer.name}
                    detail={computer.blocked}
                    disabled={computer.blocked !== null}
                    onOpen={() => newWork.open({ repoId: computer.repoId })}
                  />
                </ListEnter>
              ))}
            </div>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
