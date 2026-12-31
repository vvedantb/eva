import { AppLogo } from "@/lib/components/AppLogo";
import { SESSIONS_LEADING_SLOT } from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";
import { repoDisplayLabel } from "@/lib/utils/repoGrouping";

/** The app icon that leads a sidebar row. Every sidebar uses it, so the size is one. */
export function SidebarAppIcon({ repo }: { repo: Parameters<typeof AppLogo>[0]["repo"] }) {
  return (
    <span className={SESSIONS_LEADING_SLOT} title={repoDisplayLabel(repo)}>
      <AppLogo repo={repo} size={18} />
    </span>
  );
}
