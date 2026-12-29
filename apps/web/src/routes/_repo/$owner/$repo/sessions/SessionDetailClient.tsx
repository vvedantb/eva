import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useMutation } from "convex/react";
import { CenteredSpinner } from "@vvedantb/ui";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { sandboxAutoWakeEligible } from "@eva/shared";
import { sessionAwaitsStart } from "@eva/shared/quickTaskSessionPage";
import { useEffect, useState, type ReactNode } from "react";
import { useHeldQuery } from "@/lib/hooks/useHeldQuery";
import { useEntityDocumentTitle } from "@/lib/hooks/useDocumentTitle";
import { ChatPanel } from "./ChatPanel";
import { SandboxPanel } from "./SandboxPanel";
import { ResizablePanelLayout } from "@/lib/components/ResizablePanelLayout";
import { SandboxWorkspace } from "@/lib/components/sandbox/SandboxWorkspace";
import { useSandboxRailWidthPx } from "@/lib/components/sandbox/useSandboxRailLabels";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import { useRepo } from "@/lib/contexts/RepoContext";
import { SandboxSurfaceProviders } from "@/lib/components/sandbox/SandboxSurfaceProviders";
import {
  useAgentBrowsingAutoSwitch,
  useSandboxControls,
} from "@/lib/components/sandbox/useSandboxLifecycle";

export function SessionDetailClient({
  sessionId,
  activeSandboxTab,
  onSandboxTabChange,
  onOpenFile,
  onViewDiff,
  onOpenDocument,
  onOpenThread,
  isRouteActive = true,
  header,
}: {
  sessionId: Id<"sessions">;
  activeSandboxTab: string;
  onSandboxTabChange: (tab: string) => void;
  onOpenFile: (path: string) => void;
  onViewDiff?: (repoRelativePath?: string) => void;
  onOpenDocument: (docId: string) => void;
  onOpenThread: (rootId: string) => void;
  isRouteActive?: boolean;
  header: ReactNode;
}) {
  const { basePath, repo } = useRepo();
  const sandboxRailWidthPx = useSandboxRailWidthPx();
  const session = useHeldQuery(
    api.sessions.get,
    isRouteActive ? { id: sessionId } : "skip",
  );
  const awaitsStart = session ? sessionAwaitsStart(session) : false;
  const runFacts = useHeldQuery(
    api.sessions.getRunFacts,
    isRouteActive && awaitsStart ? { sessionId } : "skip",
    sessionId,
  );
  const isPending =
    awaitsStart && runFacts === undefined
      ? undefined
      : awaitsStart && runFacts?.hasRuns === false;
  const activeChat = useHeldQuery(
    api.sessionChats.resolveForSession,
    isRouteActive ? { sessionId } : "skip",
    sessionId,
  );
  const chatId = activeChat?._id;
  useEntityDocumentTitle(session?.title, isRouteActive);
  const startSandboxMutation = useMutation(api.sessions.startSandbox);
  const stopWorkSandbox = useMutation(api.sessions.stopWorkSandbox);
  const ensureMainChat = useMutation(api.sessionChats.ensureMain);

  const needsMainChat = isRouteActive && activeChat === null;
  /* eslint-disable no-effect/no-event-handler */
  useEffect(() => {
    if (!needsMainChat) return;
    void ensureMainChat({ sessionId });
  }, [needsMainChat, sessionId, ensureMainChat]);
  /* eslint-enable no-effect/no-event-handler */

  const prewarmDaemon = useMutation(api.sessionWorkflow.prewarmDaemon);
  const sandboxId = session?.sandboxId;
  const sandboxStatus = session?.status;
  /* eslint-disable no-effect/no-event-handler */
  useEffect(() => {
    if (!isRouteActive) return;
    if (!sandboxId || !chatId) return;
    if (sandboxStatus === "closed" || sandboxStatus === "stopping") return;
    void prewarmDaemon({ chatId });
  }, [
    isRouteActive,
    chatId,
    sandboxId,
    sandboxStatus,
    prewarmDaemon,
  ]);
  /* eslint-enable no-effect/no-event-handler */

  const {
    isSandboxActive,
    isSandboxStarting,
    isSandboxStopping,
    sandboxStartupActivity,
    handleSandboxToggle,
  } = useSandboxControls({
    status: session?.status,
    owner: { kind: "session", sessionId },
    active: isRouteActive,
    start: () => startSandboxMutation({ sessionId }),
    stop: () => stopWorkSandbox({ target: { sessionId } }),
  });
  const simpleSandboxTabs = useSimpleViewPart("sandboxTabs");

  const [expandRightSignal, setExpandRightSignal] = useState(0);

  const handleViewDiff = (repoRelativePath?: string) => {
    if (simpleSandboxTabs) return;
    if (onViewDiff) {
      onViewDiff(repoRelativePath);
    } else {
      onSandboxTabChange("review");
    }
    setExpandRightSignal((n) => n + 1);
  };
  const handleOpenDocument = (docId: string) => {
    onOpenDocument(docId);
    setExpandRightSignal((n) => n + 1);
  };
  const handleOpenThread = (rootId: string) => {
    onOpenThread(rootId);
    setExpandRightSignal((n) => n + 1);
  };

  useAgentBrowsingAutoSwitch(
    session?.agentBrowsingAt,
    () => {
      onSandboxTabChange("browser");
      setExpandRightSignal((n) => n + 1);
    },
    isRouteActive && session?.controlsComputer !== true,
  );

  const openFile = session?.controlsComputer === true ? undefined : onOpenFile;

  const withHeader = (body: ReactNode) => (
    <div className="flex h-full min-h-0 flex-col">
      {header}
      <div className="flex min-h-0 flex-1 flex-col">{body}</div>
    </div>
  );

  if (session === undefined || activeChat === undefined) {
    return withHeader(<CenteredSpinner label="Loading session" />);
  }

  if (session === null) {
    return withHeader(
      <EntityNotFound entityLabel="session" backTo={`${basePath}/sessions`} />,
    );
  }

  if (activeChat === null) {
    return withHeader(<CenteredSpinner label="Opening chat" />);
  }

  const isDeleted = session.deletedAt !== undefined;
  const chatPanel = (
    <ChatPanel
      key={activeChat._id}
      session={session}
      chat={activeChat}
      sandboxStartupActivity={sandboxStartupActivity}
      isSandboxActive={isSandboxActive}
      isSandboxToggling={isSandboxStarting || isSandboxStopping}
      isSandboxStopping={isSandboxStopping}
      onSandboxToggle={handleSandboxToggle}
      isRouteActive={isRouteActive}
      isPending={isPending}
      onOpenFile={openFile}
      onOpenDocument={handleOpenDocument}
      onThreadOpen={handleOpenThread}
    />
  );

  return (
    <SandboxSurfaceProviders
      onOpenFile={openFile}
      onOpenDiffsTab={handleViewDiff}
      onShowPreview={(taken) => {
        if (!taken) onSandboxTabChange("preview");
        setExpandRightSignal((n) => n + 1);
      }}
    >
      <SandboxWorkspace
        owner={{ kind: "session", sessionId }}
        storageScope={`session:${sessionId}`}
        sandboxId={session.sandboxId}
        isActive={isSandboxActive}
        terminalPanes={session.terminalPanes}
        hotkeyEnabled={isRouteActive}
      >
        {(panes, owner, terminalPanel) => (
          <ResizablePanelLayout
            chatPane="left"
            leftPanel={() => withHeader(chatPanel)}
            rightPanel={({ rightPanelCollapsed, onToggleRightPanel }) => (
              <SandboxPanel
                session={session}
                chat={activeChat}
                isActive={isSandboxActive}
                isRouteActive={isRouteActive}
                devPort={session.devPort ?? repo.devPort}
                devCommand={session.devCommand ?? repo.devCommand}
                owner={owner}
                panes={panes}
                terminalPanel={terminalPanel}
                activeTab={activeSandboxTab}
                onTabChange={onSandboxTabChange}
                onStartSandbox={
                  isDeleted || isSandboxStopping || isPending !== false
                    ? undefined
                    : () => {
                        void handleSandboxToggle("start");
                      }
                }
                isSandboxStarting={isSandboxStarting}
                autoWakeEligible={sandboxAutoWakeEligible({
                  status: session.status,
                  sandboxId: session.sandboxId,
                  sandboxError: session.sandboxError,
                  canStart: !isDeleted && session.archive === undefined,
                  isBusy: false,
                })}
                collapsed={rightPanelCollapsed}
                onToggle={onToggleRightPanel}
                miniPlayer={
                  session.numId !== undefined
                    ? {
                        returnTo: `${basePath}/sessions/${session.numId}/preview`,
                        title: session.title,
                      }
                    : undefined
                }
              />
            )}
            leftDefaultSize="40%"
            leftMinWidthPx={350}
            rightMinWidthPx={300}
            defaultRightCollapsed={!awaitsStart}
            rightCollapsedSizePx={sandboxRailWidthPx}
            seamlessSeparator
            storageKey="sandbox-collapsed"
            collapsedStorageKey={`sandbox-collapsed:${sessionId}`}
            expandRightSignal={expandRightSignal}
            hotkeyEnabled={isRouteActive}
            mobilePaneLabels={{ left: "Chat", right: "Sandbox" }}
          />
        )}
      </SandboxWorkspace>
    </SandboxSurfaceProviders>
  );
}
