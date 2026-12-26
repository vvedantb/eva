import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { IconSparkles } from "@tabler/icons-react";
import { PinnedViewLink } from "@/lib/components/sidebar/_components/PinnedViewLink";
import {
  automationsHubHref,
  isAutomationsHubPath,
} from "@/lib/components/sidebar/_utils/repoAutomationPaths";
import { repoSubPathMatches } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { useLastPickedApp } from "@/lib/hooks/useLastPickedApp";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

interface AutomationsHubLinkProps {
  pathname: string;
  onNavigate: () => void;
}

/** The button under the Automations panel's New button that opens the Hub. */
export function AutomationsHubLink(props: AutomationsHubLinkProps) {
  const repos = useQuery(api.githubRepos.list, {});
  if (repos === undefined || repos.length === 0) return null;
  return <HubLink repos={repos} {...props} />;
}

function HubLink({
  repos,
  pathname,
  onNavigate,
}: AutomationsHubLinkProps & { repos: RepoWithLogo[] }) {
  const lastPicked = useLastPickedApp();
  const appFilter = useAppFilter(repos);
  const app =
    repos.find((repo) => repoSubPathMatches(repo, pathname, "/automations")) ??
    repos.find((repo) => repo._id === lastPicked.appId) ??
    appFilter.selected ??
    repos[0];
  return (
    <div className="flex items-center px-2 pb-1">
      <PinnedViewLink
        to={automationsHubHref(app)}
        label="Automations Hub"
        icon={IconSparkles}
        isActive={isAutomationsHubPath(app, pathname)}
        onClick={onNavigate}
      />
    </div>
  );
}
