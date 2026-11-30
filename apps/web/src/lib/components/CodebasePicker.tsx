import { Link } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import {
  Card,
  CardContent,
  CenteredSpinner,
  ListEnter,
  EmptyState,
} from "@vvedantb/ui";
import { IconBrandGithub, IconTerminal2 } from "@tabler/icons-react";
import { RepoLogo } from "@/lib/components/RepoLogo";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";

interface CodebaseCard {
  repo: RepoWithLogo;
  label: string;
}

interface CodebasePickerProps {
  hrefFor: (repo: RepoWithLogo) => string;
  cards?: (repos: RepoWithLogo[]) => CodebaseCard[];
}

function oneCardPerApp(repos: RepoWithLogo[]): CodebaseCard[] {
  return repos.map((repo) => ({ repo, label: repoDisplayLabel(repo) }));
}

/** "Select a codebase" landing for a cross-app rail section (Sessions, Documents, …). */
export function CodebasePicker({
  hrefFor,
  cards = oneCardPerApp,
}: CodebasePickerProps) {
  const repos = useQuery(api.githubRepos.list, {});
  const entries = repos === undefined ? undefined : cards(repos);

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center">
      <div className="w-full max-w-md">
        <h1 className="mb-4 text-lg font-semibold tracking-[-0.02em] text-foreground">
          Select a codebase
        </h1>
        {entries === undefined ? (
          <CenteredSpinner label="Loading codebases" />
        ) : entries.length === 0 ? (
          <EmptyState.Root>
            <EmptyState.Icon icon={IconTerminal2} size={28} />
            <EmptyState.Title>No codebases yet</EmptyState.Title>
            <EmptyState.Description>
              Connect a repository to get started.
            </EmptyState.Description>
          </EmptyState.Root>
        ) : (
          <div className="space-y-2">
            {entries.map(({ repo, label }, index) => (
              <ListEnter key={repo._id} index={index}>
                <Link
                  to={hrefFor(repo)}
                  className="block rounded-surface focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/35"
                >
                  <Card className="motion-emphasized ui-surface-interactive cursor-pointer">
                    <CardContent className="flex items-center gap-3 p-4">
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
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          {label}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {repo.owner}/{repo.name}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              </ListEnter>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
