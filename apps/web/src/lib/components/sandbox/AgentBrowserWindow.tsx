import { createPortal } from "react-dom";
import { AnimatePresence } from "motion/react";
import type { Id } from "@eva/backend";
import { DesktopPanel } from "@/routes/_repo/$owner/$repo/sessions/DesktopPanel";
import { MiniPlayerWindow } from "./_components/MiniPlayerWindow";
import { SandboxPaneBoundary } from "./SandboxPaneBoundary";
import { AGENT_BROWSER_SLOT } from "./usePreviewMiniPlayerFrame";

export function AgentBrowserWindow({
  open,
  cacheKey,
  sandboxId,
  repoId,
  agentBrowsingAt,
  onOpenTab,
  onClose,
}: {
  open: boolean;
  cacheKey: string;
  sandboxId: string | undefined;
  repoId: Id<"githubRepos">;
  agentBrowsingAt: number | undefined;
  onOpenTab: () => void;
  onClose: () => void;
}) {
  return createPortal(
    <AnimatePresence>
      {open ? (
        <MiniPlayerWindow
          key={cacheKey}
          entryKey={`agent-browser:${cacheKey}`}
          slot={AGENT_BROWSER_SLOT}
          label="Agent browser"
          title="Agent is browsing"
          expandLabel="Open Browser tab"
          onExpand={onOpenTab}
          onClose={onClose}
        >
          <div className="relative min-h-0 flex-1">
            <SandboxPaneBoundary label="Browser">
              <DesktopPanel
                cacheKey={cacheKey}
                sandboxId={sandboxId}
                isActive
                repoId={repoId}
                surface="browser"
                agentBrowsingAt={agentBrowsingAt}
                viewOnly
              />
            </SandboxPaneBoundary>
          </div>
        </MiniPlayerWindow>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
