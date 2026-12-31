import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { Suspense, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api, type Doc, type Id, type SandboxOwner } from "@eva/backend";
import { cn, useMediaQuery } from "@vvedantb/ui";
import {
  DESKTOP_PORT,
  EDITOR_PORT,
  isAgentBrowsingActive,
  previewWakeUrl,
} from "@eva/shared";
import { slugifyAppTabName } from "@eva/shared/appTabSlug";
import { isSandboxVmTab } from "@/lib/search-params";
import { SandboxPresenceBeacon } from "./SandboxPresenceBeacon";
import { SandboxAutoWake } from "./SandboxAutoWake";
import type { PreviewPortOption } from "@/lib/components/PreviewNavBar";
import { CustomTabPanel } from "./CustomTabPanel";
import { WebPreviewPanel } from "@/routes/_repo/$owner/$repo/sessions/WebPreviewPanel";
import { EditorPanel } from "@/routes/_repo/$owner/$repo/sessions/EditorPanel";
import { DesktopPanel } from "@/routes/_repo/$owner/$repo/sessions/DesktopPanel";
import { AgentBrowserWindow } from "./AgentBrowserWindow";
import { LazyPrPanel, LazyTerminalPanel } from "./lazySandboxPanes";
import { SandboxPaneBoundary } from "./SandboxPaneBoundary";
import { PreviewPaneTabs } from "@/routes/_repo/$owner/$repo/sessions/_components/PreviewPaneTabs";
import { ConsoleDock } from "./ConsoleDock";
import { KeepAlivePane } from "./KeepAlivePane";
import { sandboxOwnerParentId } from "./PreviewToolCallExecutor";
import type { SandboxPanesApi } from "./useSandboxPanes";
import type { SandboxPreviewApi } from "./useSandboxPreview";
import type { PreviewMiniPlayerSource } from "./previewMiniPlayerStore";
import type { PreviewAnnotationTarget } from "./annotationSend";
import {
  useIsHiddenSandboxTab,
} from "@/lib/hooks/simpleViewHidden";
import { useFloatingAgentBrowser } from "@/lib/hooks/useFloatingAgentBrowser";
import { useUserEngaged } from "@/lib/hooks/useUserEngaged";

interface SandboxPaneSlotsProps {
  activeTab: string;
  panes: SandboxPanesApi;
  preview: SandboxPreviewApi;
  owner: SandboxOwner;
  sandboxId: string | undefined;
  isActive: boolean;
  repoId: Id<"githubRepos">;
  cacheKey: string;
  devCommand?: string;
  prUrl?: string;
  customTabs?: ReadonlyArray<Doc<"appTabs">>;
  agentBrowsingAt?: number;
  onReleaseBrowserLock?: () => void;
  runConsoleDevCommandOnConnect?: boolean;
  onStartSandbox?: () => void;
  isSandboxStarting?: boolean;
  annotation: PreviewAnnotationTarget;
  miniPlayer: Omit<PreviewMiniPlayerSource, "sandboxId"> | undefined;
  previewPortOptions?: readonly PreviewPortOption[];
  viewState: SandboxViewState | undefined;
  presenceEnabled?: boolean;
  onScreen?: boolean;
  autoWakeEligible?: boolean;
  onShowBrowserTab: (() => void) | undefined;
}

export type SandboxViewState = FunctionReturnType<
  typeof api.sandboxPanes.getViewState
>;

function previewPanePath(
  viewState: SandboxViewState | undefined,
  paneId: string | undefined,
): string | undefined {
  if (viewState === undefined) return undefined;
  const path =
    paneId === undefined
      ? viewState?.previewPath
      : viewState?.previewPanePaths?.find((entry) => entry.paneId === paneId)
          ?.path;
  return path ?? "/";
}

function withPreviewPanePath(
  viewState: NonNullable<SandboxViewState>,
  paneId: string | undefined,
  path: string,
): NonNullable<SandboxViewState> {
  if (paneId === undefined) return { ...viewState, previewPath: path };
  const others = (viewState.previewPanePaths ?? []).filter(
    (entry) => entry.paneId !== paneId,
  );
  return { ...viewState, previewPanePaths: [...others, { paneId, path }] };
}

export function SandboxPaneSlots({
  activeTab,
  panes,
  preview,
  owner,
  sandboxId,
  isActive,
  repoId,
  cacheKey,
  devCommand,
  prUrl,
  customTabs,
  agentBrowsingAt,
  onReleaseBrowserLock,
  runConsoleDevCommandOnConnect = true,
  onStartSandbox,
  isSandboxStarting,
  annotation,
  miniPlayer,
  previewPortOptions,
  viewState,
  presenceEnabled = true,
  onScreen = true,
  autoWakeEligible,
  onShowBrowserTab,
}: SandboxPaneSlotsProps) {
  const simpleSandboxTabs = useSimpleViewPart("sandboxTabs");
  const wake = { onStartSandbox, isSandboxStarting };
  const isHiddenTab = useIsHiddenSandboxTab();
  const resolvedTab = isHiddenTab(activeTab) ? "preview" : activeTab;
  const floatingBrowserEnabled = useFloatingAgentBrowser();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [closedBrowsingAt, setClosedBrowsingAt] = useState<number>();
  const desktopTabActive =
    resolvedTab === "browser" || resolvedTab === "computer";
  const browserFloats =
    floatingBrowserEnabled &&
    isDesktop &&
    onShowBrowserTab !== undefined &&
    isActive &&
    isAgentBrowsingActive(agentBrowsingAt) &&
    closedBrowsingAt !== agentBrowsingAt &&
    !(presenceEnabled && desktopTabActive);
  const entityId = sandboxOwnerParentId(owner);
  const currentUserId = useQuery(api.auth.me);
  const idlePause = useQuery(api.sandboxIdlePause.getSandboxIdlePauseSettings);
  const engaged = useUserEngaged();
  const setPreviewPath = useMutation(
    api.sandboxPanes.setPreviewPath,
  ).withOptimisticUpdate((localStore, args) => {
    const current = localStore.getQuery(api.sandboxPanes.getViewState, {
      owner: args.owner,
    });
    if (!current) return;
    localStore.setQuery(
      api.sandboxPanes.getViewState,
      { owner: args.owner },
      withPreviewPanePath(current, args.paneId, args.path),
    );
  });
  const setTerminalHistoryTail = useMutation(
    api.sandboxPanes.setTerminalHistoryTail,
  );
  const beaconActive =
    presenceEnabled &&
    engaged &&
    isActive &&
    isSandboxVmTab(resolvedTab) &&
    currentUserId !== undefined &&
    currentUserId !== null;
  const wakeHrefForPath = (path: string, port?: number) =>
    previewWakeUrl(window.location.origin, {
      kind: owner.kind,
      id: String(entityId),
      port,
      path,
    });
  const {
    previewIds,
    consolePane,
    resolvedPreviewActive,
    setPreviewActive,
    handleClosePreview,
  } = panes;

  const previewRegion = (
    <div className="flex h-full min-h-0 flex-col">
      <div className={resolvedTab === "preview" ? undefined : "hidden"}>
        <PreviewPaneTabs
          previewIds={previewIds}
          activeId={resolvedPreviewActive}
          onSelect={setPreviewActive}
          onClose={handleClosePreview}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        {previewIds.length === 0 ? (
          <div
            className={
              resolvedTab === "preview"
                ? "flex flex-1 items-center justify-center text-sm text-muted-foreground"
                : "hidden"
            }
          >
            Preparing preview...
          </div>
        ) : null}
        {previewIds.map((id, index) => (
          <div
            key={id}
            className={cn(
              resolvedPreviewActive === id
                ? "flex min-h-0 flex-1 flex-col"
                : "hidden",
            )}
          >
            <WebPreviewPanel
              isActive={isActive}
              isShown={
                resolvedTab === "preview" && resolvedPreviewActive === id
              }
              sandboxId={sandboxId}
              previewInfo={preview.previewInfo}
              isLoading={preview.isLoading}
              error={preview.error}
              iframeKey={preview.iframeKey}
              onRefresh={preview.reloadPreview}
              onRestartProxy={preview.restartProxy}
              port={preview.effectivePort}
              onPortChange={preview.setPort}
              portOptions={previewPortOptions}
              pathStorageKey={[
                "eva",
                owner.kind,
                cacheKey,
                "preview-path",
                id,
                preview.effectivePort,
              ].join(":")}
              toolCallParentId={sandboxOwnerParentId(owner)}
              path={previewPanePath(viewState, index === 0 ? undefined : id)}
              onPathChange={(path) => {
                void setPreviewPath({
                  owner,
                  path,
                  ...(index === 0 ? {} : { paneId: id }),
                });
              }}
              onStartSandbox={onStartSandbox}
              isSandboxStarting={isSandboxStarting}
              annotation={annotation}
              evaWorking={annotation.isExecuting}
              miniPlayer={
                resolvedTab === "preview" && resolvedPreviewActive === id
                  ? miniPlayer
                  : undefined
              }
              externalHrefForPath={(path) =>
                wakeHrefForPath(path, preview.effectivePort)
              }
            />
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <>
      {beaconActive ? (
        <SandboxPresenceBeacon
          entityId={String(entityId)}
          userId={currentUserId}
        />
      ) : null}
      {idlePause?.mode === "on" &&
      autoWakeEligible &&
      presenceEnabled &&
      engaged &&
      !isActive &&
      !isSandboxStarting &&
      onStartSandbox &&
      isSandboxVmTab(resolvedTab) ? (
        <SandboxAutoWake wakeKey={String(entityId)} onWake={onStartSandbox} />
      ) : null}
      <div
        className={
          resolvedTab === "preview"
            ? "flex h-full min-h-0 flex-col overflow-hidden"
            : "hidden"
        }
      >
        <SandboxPaneBoundary label="Preview">
          {simpleSandboxTabs ? (
            previewRegion
          ) : (
            <ConsoleDock
              controller={panes.consoleDock}
              preview={previewRegion}
              renderConsole={(visible) =>
                consolePane ? (
                  <div className="flex h-full min-h-0 flex-col overflow-hidden">
                    <Suspense fallback={null}>
                      <LazyTerminalPanel
                        owner={owner}
                        sandboxId={sandboxId}
                        isActive={isActive}
                        ptyInstanceId={consolePane.id}
                        isForeground={resolvedTab === "preview" && visible}
                        runDevCommandOnConnect={runConsoleDevCommandOnConnect}
                        devCommand={devCommand}
                        stickyHistoryTail={
                          viewState === undefined
                            ? undefined
                            : (viewState?.terminalHistoryTail ?? "")
                        }
                        onStickyHistoryTailChange={(tail) => {
                          void setTerminalHistoryTail({ owner, tail });
                        }}
                      />
                    </Suspense>
                  </div>
                ) : null
              }
            />
          )}
        </SandboxPaneBoundary>
      </div>
      <KeepAlivePane
        active={resolvedTab === "editor"}
        discard={!onScreen}
        className="h-full"
      >
        <SandboxPaneBoundary label="Editor">
          <EditorPanel
            cacheKey={cacheKey}
            sandboxId={sandboxId}
            isActive={isActive}
            repoId={repoId}
            externalHref={wakeHrefForPath("/", EDITOR_PORT)}
            wake={wake}
          />
        </SandboxPaneBoundary>
      </KeepAlivePane>
      <KeepAlivePane
        active={desktopTabActive}
        discard={!onScreen || browserFloats}
        className="h-full"
      >
        <SandboxPaneBoundary
          label={resolvedTab === "browser" ? "Browser" : "Computer"}
        >
          <DesktopPanel
            cacheKey={cacheKey}
            sandboxId={sandboxId}
            isActive={isActive}
            repoId={repoId}
            surface={resolvedTab === "browser" ? "browser" : "desktop"}
            agentBrowsingAt={agentBrowsingAt}
            onReleaseLock={onReleaseBrowserLock}
            externalHref={wakeHrefForPath("/", DESKTOP_PORT)}
            wake={wake}
          />
        </SandboxPaneBoundary>
      </KeepAlivePane>
      {onShowBrowserTab ? (
        <AgentBrowserWindow
          open={browserFloats}
          cacheKey={cacheKey}
          sandboxId={sandboxId}
          repoId={repoId}
          agentBrowsingAt={agentBrowsingAt}
          onOpenTab={onShowBrowserTab}
          onClose={() => setClosedBrowsingAt(agentBrowsingAt)}
        />
      ) : null}
      <KeepAlivePane active={resolvedTab === "review"} className="h-full">
        <SandboxPaneBoundary label="Review">
          <LazyPrPanel
            owner={owner}
            prUrl={prUrl}
            repoId={repoId}
            isActive={resolvedTab === "review"}
          />
        </SandboxPaneBoundary>
      </KeepAlivePane>
      {simpleSandboxTabs
        ? null
        : customTabs?.map((tab) => {
            const slug = slugifyAppTabName(tab.name);
            return (
              <KeepAlivePane
                key={tab._id}
                active={resolvedTab === slug}
                discard={!onScreen}
                className="h-full"
              >
                <SandboxPaneBoundary label={tab.name}>
                  <CustomTabPanel
                    name={tab.name}
                    port={tab.port}
                    sandboxId={sandboxId}
                    isActive={isActive}
                    isForeground={resolvedTab === slug}
                    previewPort={preview.effectivePort}
                    repoId={repoId}
                    externalHref={wakeHrefForPath(
                      `/__tab/${tab.port}/`,
                      preview.effectivePort,
                    )}
                    wake={wake}
                  />
                </SandboxPaneBoundary>
              </KeepAlivePane>
            );
          })}
    </>
  );
}
