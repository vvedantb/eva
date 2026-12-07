import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { Tabs, TabsList, TabsTrigger } from "@vvedantb/ui";
import { AppFilter } from "@/lib/components/AppFilter";
import { GlobalSettingsSidebar } from "@/lib/components/sidebar/GlobalSettingsSidebar";
import { SettingsSidebar } from "@/lib/components/sidebar/SettingsSidebar";
import { GLOBAL_SETTINGS_NAV } from "@/lib/components/sidebar/globalSettingsNav";
import { repoMatchesPath } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import {
  isAppSettingsPath,
  parseSidebarRepoRoute,
} from "@/lib/components/sidebar/sidebarPanelState";
import { appSettingsHref, hrefToNavigateOptions } from "@/lib/utils/repoUrl";

const USER_SETTINGS_HREF = GLOBAL_SETTINGS_NAV[0].href;

interface SettingsPanelProps {
  pathname: string;
  onNavigate?: () => void;
}

/**
 * The one Settings panel, opened from the rail gear. "App" (first, the most
 * used) holds one app's settings with a picker for which app; "You" holds the
 * user's own settings. The URL picks the tab, so both are plain links: an
 * app's `/settings/...` is App, root `/settings/...` is You. Simple view has
 * no app settings, so it shows only the user's list.
 */
export function SettingsPanel({ pathname, onNavigate }: SettingsPanelProps) {
  const navigate = useNavigate();
  const simpleNavigation = useSimpleViewPart("navigation");
  const repos = useQuery(api.githubRepos.list, {});
  const currentApp = repos?.find((repo) => repoMatchesPath(repo, pathname));
  const tabApp = currentApp ?? repos?.[0];
  const onAppTab = isAppSettingsPath(pathname);

  if (simpleNavigation || tabApp === undefined) {
    return <GlobalSettingsSidebar pathname={pathname} onNavigate={onNavigate} />;
  }

  const { repoBasePath } = parseSidebarRepoRoute(pathname);
  const appSubPath =
    onAppTab && repoBasePath !== null
      ? pathname.slice(`${repoBasePath}/settings`.length) || "/config"
      : "/config";

  const go = (href: string) => {
    void navigate(hrefToNavigateOptions(href));
    onNavigate?.();
  };

  return (
    <div className="space-y-3">
      <Tabs
        value={onAppTab ? "app" : "you"}
        onValueChange={(value) => {
          if (value === "app") go(appSettingsHref(tabApp));
          if (value === "you") go(USER_SETTINGS_HREF);
        }}
      >
        <TabsList variant="segmented" className="h-8 w-full">
          <TabsTrigger value="app" className="flex-1 px-2.5 py-1 text-xs">
            App
          </TabsTrigger>
          <TabsTrigger value="you" className="flex-1 px-2.5 py-1 text-xs">
            You
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {onAppTab && repoBasePath !== null ? (
        <>
          <AppFilter
            allowAll={false}
            value={tabApp._id}
            onChange={(nextId) => {
              const next = repos?.find((repo) => repo._id === nextId);
              if (next) go(appSettingsHref(next, appSubPath));
            }}
            repos={repos ?? []}
            className="w-full max-w-none justify-start sm:max-w-none"
          />
          <SettingsSidebar
            basePath={repoBasePath}
            pathname={pathname}
            onNavigate={onNavigate}
          />
        </>
      ) : (
        <GlobalSettingsSidebar pathname={pathname} onNavigate={onNavigate} />
      )}
    </div>
  );
}
