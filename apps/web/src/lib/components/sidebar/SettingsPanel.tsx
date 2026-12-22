import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { AppFilter } from "@/lib/components/AppFilter";
import { GlobalSettingsSidebar } from "@/lib/components/sidebar/GlobalSettingsSidebar";
import { SettingsSidebar } from "@/lib/components/sidebar/SettingsSidebar";
import { repoMatchesPath } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import {
  isAppSettingsPath,
  parseSidebarRepoRoute,
} from "@/lib/components/sidebar/sidebarPanelState";
import { appSettingsHref, hrefToNavigateOptions } from "@/lib/utils/repoUrl";

interface SettingsPanelProps {
  pathname: string;
  onNavigate?: () => void;
}

export function SettingsPanel({ pathname, onNavigate }: SettingsPanelProps) {
  const { repoBasePath } = parseSidebarRepoRoute(pathname);
  if (!isAppSettingsPath(pathname) || repoBasePath === null) {
    return <GlobalSettingsSidebar pathname={pathname} onNavigate={onNavigate} />;
  }
  return (
    <AppSettingsPanel
      pathname={pathname}
      repoBasePath={repoBasePath}
      onNavigate={onNavigate}
    />
  );
}

function AppSettingsPanel({
  pathname,
  repoBasePath,
  onNavigate,
}: SettingsPanelProps & { repoBasePath: string }) {
  const navigate = useNavigate();
  const repos = useQuery(api.githubRepos.list, {});
  const currentApp = repos?.find((repo) => repoMatchesPath(repo, pathname));
  const subPath =
    pathname.slice(`${repoBasePath}/settings`.length) || "/config";

  return (
    <div className="space-y-3">
      {currentApp ? (
        <AppFilter
          allowAll={false}
          value={currentApp._id}
          onChange={(nextId) => {
            const next = repos?.find((repo) => repo._id === nextId);
            if (!next) return;
            void navigate(hrefToNavigateOptions(appSettingsHref(next, subPath)));
            onNavigate?.();
          }}
          repos={repos ?? []}
          className="w-full max-w-none justify-start sm:max-w-none"
        />
      ) : null}
      <SettingsSidebar
        basePath={repoBasePath}
        pathname={pathname}
        onNavigate={onNavigate}
      />
    </div>
  );
}
