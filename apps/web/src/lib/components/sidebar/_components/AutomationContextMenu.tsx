import { useState, type ReactNode } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { patchLoadedQuery } from "@vvedantb/server";
import { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { canRunByHand } from "@eva/shared/automations";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@vvedantb/ui";
import {
  IconExternalLink,
  IconLink,
  IconPlayerPause,
  IconPlayerPlay,
  IconPower,
  IconTrash,
} from "@tabler/icons-react";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { AutomationDeleteDialog } from "@/routes/_repo/$owner/$repo/automations/_components/AutomationDeleteDialog";

type Automation = FunctionReturnType<typeof api.automations.list>[number];

type Removal = "idle" | "confirming" | "deleting";

/**
 * The right-click menu of an automation's sidebar row. A built-in one is
 * uninstalled, as in the Hub; any other is deleted after a confirm.
 */
export function AutomationContextMenu({
  automation,
  href,
  children,
}: {
  automation: Automation;
  href: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  const [removal, setRemoval] = useState<Removal>("idle");
  const runNow = useMutation(api.automations.runNow);
  const update = useMutation(api.automations.update);
  const uninstall = useMutation(api.automations.uninstallSystemAutomation);
  const remove = useMutation(api.automations.remove).withOptimisticUpdate(
    (localStore, args) => {
      patchLoadedQuery(
        localStore,
        api.automations.list,
        { repoId: automation.repoId },
        (list) => list.filter((item) => item._id !== args.id),
      );
    },
  );
  const { systemKey } = automation;

  const confirmDelete = async () => {
    setRemoval("deleting");
    try {
      await catchMutationError(
        remove({ id: automation._id }),
        "Couldn't delete automation",
        "automation-delete",
      );
    } catch {
      setRemoval("confirming");
      return;
    }
    setRemoval("idle");
    if (router.state.location.pathname.startsWith(`${href}/`)) {
      void navigate({ to: "/automations" });
    }
  };

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div>{children}</div>
        </ContextMenuTrigger>
        <ContextMenuContent onClick={(event) => event.stopPropagation()}>
          <ContextMenuItem
            onSelect={() => {
              window.open(href, "_blank", "noopener,noreferrer");
            }}
          >
            <IconExternalLink size={16} />
            Open in new tab
          </ContextMenuItem>
          <ContextMenuItem
            onSelect={() => {
              void navigator.clipboard.writeText(window.location.origin + href);
            }}
          >
            <IconLink size={16} />
            Copy link
          </ContextMenuItem>
          <ContextMenuSeparator />
          {canRunByHand(automation.trigger) && (
            <ContextMenuItem
              disabled={!automation.description}
              onSelect={() => {
                void catchMutationError(
                  runNow({ automationId: automation._id }),
                  "Couldn't start run",
                  "automation-run-now",
                );
              }}
            >
              <IconPlayerPlay size={16} />
              Run now
            </ContextMenuItem>
          )}
          <ContextMenuItem
            onSelect={() => {
              void catchMutationError(
                update({ id: automation._id, enabled: !automation.enabled }),
                "Couldn't update automation",
                "automation-enabled",
              );
            }}
          >
            {automation.enabled ? (
              <IconPlayerPause size={16} />
            ) : (
              <IconPower size={16} />
            )}
            {automation.enabled ? "Disable" : "Enable"}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            onSelect={() => {
              if (systemKey === undefined) {
                setRemoval("confirming");
                return;
              }
              void catchMutationError(
                uninstall({ repoId: automation.repoId, key: systemKey }),
                "Couldn't uninstall automation",
                "system-automation-uninstall",
              );
            }}
          >
            <IconTrash size={16} />
            {systemKey === undefined ? "Delete" : "Uninstall"}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <AutomationDeleteDialog
        automation={
          removal === "idle"
            ? null
            : { id: automation._id, title: automation.title }
        }
        onClose={() => setRemoval("idle")}
        onConfirm={confirmDelete}
        isDeleting={removal === "deleting"}
      />
    </>
  );
}
