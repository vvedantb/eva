import { AppLogo } from "@/lib/components/AppLogo";
import {
  BreadcrumbSwitcher,
  type BreadcrumbSwitcherProps,
} from "@/lib/components/BreadcrumbSwitcher";
import { useRepo } from "@/lib/contexts/RepoContext";

export function AppTitleSwitcher(props: BreadcrumbSwitcherProps) {
  const { repo } = useRepo();
  return (
    <div className="flex w-full min-w-0 items-center gap-2 overflow-hidden text-sm">
      <AppLogo repo={repo} />
      <BreadcrumbSwitcher {...props} />
    </div>
  );
}
