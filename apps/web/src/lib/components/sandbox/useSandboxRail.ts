import { useMutation } from "convex/react";
import { api, type Id, type SandboxOwner } from "@eva/backend";
import { useHeldQuery } from "@/lib/hooks/useHeldQuery";
import { catchMutationError } from "@/lib/utils/mutationToast";
import {
  useSandboxAnnotationSend,
  type SandboxChatBinding,
} from "@/lib/components/chat/sandboxChatBinding";
import { sandboxChatKeys } from "@/lib/components/chat/sandboxChatTurn";
import { useSandboxPreview } from "./useSandboxPreview";

const APP_PREVIEW_TABS: ReadonlySet<string> = new Set(["preview", "designs"]);

export function useSandboxRail({
  owner,
  sandboxId,
  isActive,
  repoId,
  devPort,
  devCommand,
  binding,
  activeTab,
  collapsed,
  active = true,
}: {
  owner: SandboxOwner;
  sandboxId: string | undefined;
  isActive: boolean;
  repoId: Id<"githubRepos">;
  devPort: number | undefined;
  devCommand: string | undefined;
  binding: SandboxChatBinding;
  activeTab: string;
  collapsed: boolean;
  active?: boolean;
}) {
  const viewState = useHeldQuery(
    api.sandboxPanes.getViewState,
    active ? { owner } : "skip",
  );
  const releaseBrowserLock = useMutation(api.sandboxPanes.releaseBrowserLock);
  const preview = useSandboxPreview({
    owner,
    sandboxId,
    isActive,
    isRouteActive: active,
    previewOpen: !collapsed && APP_PREVIEW_TABS.has(activeTab),
    repoId,
    devPort,
  });
  const annotation = useSandboxAnnotationSend(binding, repoId);
  const { draftTarget } = sandboxChatKeys(binding.entity);

  return {
    preview,
    reviewTarget: draftTarget ?? null,
    agentBrowsingAt: viewState?.agentBrowsingAt,
    paneSlots: {
      owner,
      sandboxId,
      isActive,
      repoId,
      devCommand,
      preview,
      viewState,
      annotation,
      agentBrowsingAt: viewState?.agentBrowsingAt,
      onReleaseBrowserLock: () =>
        void catchMutationError(
          releaseBrowserLock({ owner }),
          "Couldn't unlock browser",
          "sandbox-browser-unlock",
        ).catch(() => undefined),
      runConsoleDevCommandOnConnect: false,
      onScreen: active,
    },
  };
}
