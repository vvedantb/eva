import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useConvex, useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Spinner,
} from "@vvedantb/ui";
import { AppFilter } from "@/lib/components/AppFilter";
import { repoBasePaths } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { useLastPickedApp } from "@/lib/hooks/useLastPickedApp";
import { entityPathSegment } from "@/lib/numId";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";

/**
 * New automation: a title, in the app picked in the dialog. Starts on
 * `defaultAppId` (the open app's page), else the last picked app, else the app
 * filter's, else the first app, and opens the automation once created.
 */
export function NewAutomationDialog({
  defaultAppId,
  onClose,
  onNavigate,
}: {
  defaultAppId?: string;
  onClose: () => void;
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const convex = useConvex();
  const createAutomation = useMutation(api.automations.create);
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const lastPicked = useLastPickedApp();
  const [pickedId, setPickedId] = useState(defaultAppId ?? lastPicked.appId);
  const [title, setTitle] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const app =
    repos?.find((repo) => repo._id === pickedId) ??
    appFilter.selected ??
    repos?.[0];
  if (app === undefined) return null;

  const createdSegment = async (id: Id<"automations">) => {
    const created = await convex.query(api.automations.get, { id });
    return created ? entityPathSegment(created) : null;
  };

  const handleCreate = async () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setIsCreating(true);
    try {
      const id = await createAutomation({ repoId: app._id, title: trimmed });
      const segment = await createdSegment(id);
      if (!segment) {
        setIsCreating(false);
        return;
      }
      onClose();
      mutationSuccess("Automation created", "automation-create");
      void navigate({
        to: toInternalRepoHref(
          `${repoBasePaths(app)[0]}/automations/${segment}`,
        ),
      });
      if (onNavigate) onNavigate();
    } catch {
      mutationError("Couldn't create automation", "automation-create");
      setIsCreating(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !isCreating) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New Automation</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Title</label>
            <Input
              placeholder="e.g., Update dependencies weekly"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter" && title.trim()) void handleCreate();
              }}
            />
          </div>
          <DialogFooter>
            {(repos?.length ?? 0) > 1 ? (
              <div className="mr-auto">
                <AppFilter
                  allowAll={false}
                  value={app._id}
                  onChange={(repoId) => {
                    setPickedId(repoId);
                    lastPicked.remember(repoId);
                  }}
                  repos={repos ?? []}
                  className="h-7"
                />
              </div>
            ) : null}
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={isCreating || !title.trim()}
            >
              {isCreating ? <Spinner size="sm" /> : "Create"}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
