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
import { useSubagentRoster } from "./useSubagentRoster";

/** Rail tabs that render the app preview: Preview and Designs. */
const APP_PREVIEW_TABS: ReadonlySet<string> = new Set(["preview", "designs"]);

/**
 * What every sandbox rail reads (session, quick task, project, a project's
 * task pane): the owner's view state, the preview, the chat its preview
 * annotations and review comments go to, and the Agents roster. `paneSlots`
 * spreads into `SandboxPaneSlots`; the host adds its tab, panes and the
 * props only it knows.
 *
 * `active` false (a hidden cached session shell) skips the live reads and
 * holds what was last painted.
 *
 * The preview (and so the dev server, which Eva starts on demand) only loads
 * while the rail is expanded on a tab that shows the app.
 */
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
  const annotation = useSandboxAnnotationSend(binding);
  const roster = useSubagentRoster({ binding, sandboxRunning: isActive });
  const { draftTarget } = sandboxChatKeys(binding.entity);

  return {
    preview,
    roster,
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
