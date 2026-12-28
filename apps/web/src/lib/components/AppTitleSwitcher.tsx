import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { AppLogo } from "@/lib/components/AppLogo";
import {
  BreadcrumbSwitcher,
  type BreadcrumbSwitcherProps,
} from "@/lib/components/BreadcrumbSwitcher";
import { useRepo } from "@/lib/contexts/RepoContext";

export function AppTitleSwitcher(
  props: Omit<BreadcrumbSwitcherProps, "leading">,
) {
  const { repo, repoId } = useRepo();
  const logoUrl = useQuery(api.githubRepos.getLogoUrl, { repoId });
  return (
    <div className="flex w-full min-w-0 items-center overflow-hidden text-sm">
      <BreadcrumbSwitcher
        {...props}
        leading={<AppLogo repo={{ ...repo, logoUrl }} />}
      />
    </div>
  );
}
