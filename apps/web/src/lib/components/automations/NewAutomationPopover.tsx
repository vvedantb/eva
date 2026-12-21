import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useConvex, useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import { CreatePopover } from "@/lib/components/CreatePopover";
import { repoBasePaths } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { entityPathSegment } from "@/lib/numId";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

/** New automation from a title and app; opens the automation once created. */
export function NewAutomationPopover({
  children,
  defaultAppId,
  onNavigate,
}: {
  children: ReactNode;
  defaultAppId?: Id<"githubRepos">;
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const convex = useConvex();
  const createAutomation = useMutation(api.automations.create);

  const createAndFindSegment = async (repoId: Id<"githubRepos">, title: string) => {
    const id = await createAutomation({ repoId, title });
    const created = await convex.query(api.automations.get, { id });
    return created ? entityPathSegment(created) : null;
  };

  const create = async (title: string, app: RepoWithLogo) => {
    let segment: string | null = null;
    try {
      segment = await createAndFindSegment(app._id, title);
    } catch {
      mutationError("Couldn't create automation", "automation-create");
      return false;
    }
    if (!segment) return false;
    mutationSuccess("Automation created", "automation-create");
    void navigate({
      to: toInternalRepoHref(`${repoBasePaths(app)[0]}/automations/${segment}`),
    });
    if (onNavigate) onNavigate();
    return true;
  };

  return (
    <CreatePopover
      placeholder="e.g., Update dependencies weekly"
      defaultAppId={defaultAppId}
      onCreate={create}
    >
      {children}
    </CreatePopover>
  );
}
