import { useEffect, useEffectEvent, useRef, useState } from "react";
import { mountPreviewSelectGlow } from "@eva/shared/previewSelectGlow";
import {
  cn,
  Spinner,
  Button,
  WebPreview,
  useMediaQuery,
} from "@vvedantb/ui";
import { useSessionStorage } from "usehooks-ts";
import { PREVIEW_ASLEEP_LABEL, PREVIEW_WAITING_LABEL } from "@eva/shared";
import { usePopOutPreview } from "@/lib/hooks/usePopOutPreview";
import { SandboxAsleepState } from "@/lib/components/sandbox/SandboxAsleepState";
import { IconRefresh, IconWorld } from "@tabler/icons-react";
import {
  buildUrlWithPath,
  navigatePreviewIframe,
  normalizePreviewPath,
  type PreviewPortOption,
} from "@/lib/components/PreviewNavBar";
import {
  PersistentPreviewBody,
  useFullscreenElement,
  usePreviewIframeElement,
} from "@/lib/components/sandbox/previewIframeHost";
import {
  PreviewToolCallExecutor,
  type PreviewToolCallParentId,
} from "@/lib/components/sandbox/PreviewToolCallExecutor";
import { resolveMiniPlayerLogicalSize } from "@/lib/components/sandbox/previewContain";
import {
  closePreviewMiniPlayer,
  openPreviewMiniPlayer,
  usePreviewMiniPlayer,
  type PreviewMiniPlayerSource,
} from "@/lib/components/sandbox/previewMiniPlayerStore";
import type { PreviewAnnotationTarget } from "@/lib/components/sandbox/annotationSend";
import { registerPreviewPageHandler } from "@/lib/components/sandbox/previewCommentPage";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import {
  nextPreviewSelectMode,
  previewPagePathname,
  type PreviewSelectEvent,
  type PreviewSelectMode,
} from "@eva/shared/previewComments";
import { usePreviewScreenshot } from "./_components/usePreviewScreenshot";
import { usePreviewToolbarBridge } from "./_components/usePreviewToolbarBridge";
import { PreviewAnnotationLayer } from "./_components/PreviewAnnotationLayer";
import { isResolved } from "@/lib/components/previewComments/PreviewCommentsDrawer";
import {
  HostedPreviewCommentPopover,
  HostedPreviewCommentsDrawer,
} from "./_components/HostedPreviewComments";
import { usePreviewCommentPins } from "./_components/usePreviewCommentPins";
import { useLinkedPreviewComment } from "./_components/useLinkedPreviewComment";
import type { PreviewComment } from "@/lib/components/previewComments/PreviewCommentCard";
import { PreviewSketchLayer } from "./_components/PreviewSketchLayer";
import { usePendingPreviewSnapshots } from "@/lib/contexts/PendingPreviewSnapshotsContext";
import { usePublishPreviewViewport } from "@/lib/contexts/PreviewViewportContext";
import { PreviewDeviceToolbar } from "./_components/PreviewDeviceToolbar";
import { PreviewFloatingPlaceholder } from "./_components/PreviewFloatingPlaceholder";
import { PreviewPanelNavBar } from "./_components/PreviewPanelNavBar";
import { PreviewWorkingPill } from "./_components/PreviewWorkingPill";
import { PreviewViewportFrame } from "./_components/PreviewViewportFrame";
import {
  FILL_PREVIEW_VIEWPORT,
  findPreviewViewportPreset,
  framedPreviewViewport,
  parsePreviewContainSize,
  parsePreviewViewport,
  readStoredPreviewViewport,
  serializePreviewContainSize,
  serializePreviewViewport,
  togglePreviewContain,
  togglePreviewDevice,
  type PreviewFramingChange,
  type PreviewViewport,
} from "./_utils/previewViewport";

const selectGlowRef = (host: HTMLDivElement | null) =>
  host ? mountPreviewSelectGlow(host) : undefined;

interface PreviewInfo {
  url: string;
  port: number;
}

interface WebPreviewPanelProps {
  isActive: boolean;
  isShown: boolean;
  sandboxId: string | undefined;
  previewInfo: PreviewInfo | null;
  isLoading: boolean;
  error: string | null;
  iframeKey: number;
  onRefresh: () => void;
  onRestartProxy: () => void;
  port: number;
  onPortChange: (port: number) => void;
  portOptions?: readonly PreviewPortOption[];
  pathStorageKey: string;
  toolCallParentId: PreviewToolCallParentId;
  path: string | undefined;
  onPathChange: (path: string) => void;
  onStartSandbox?: () => void;
  isSandboxStarting?: boolean;
  annotation?: PreviewAnnotationTarget;
  miniPlayer?: Omit<PreviewMiniPlayerSource, "sandboxId">;
  externalHrefForPath?: (path: string) => string;
  evaWorking: boolean;
  onStop?: () => void;
}

export function WebPreviewPanel({
  isActive,
  isShown,
  sandboxId,
  previewInfo,
  isLoading,
  error,
  iframeKey,
  onRefresh,
  onRestartProxy,
  port,
  onPortChange,
  portOptions,
  pathStorageKey,
  toolCallParentId,
  path,
  onPathChange,
  onStartSandbox,
  isSandboxStarting = false,
  annotation,
  miniPlayer,
  externalHrefForPath,
  evaWorking,
  onStop,
}: WebPreviewPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selectMode, setSelectMode] = useState<PreviewSelectMode>("off");
  const changeSelect = (event: PreviewSelectEvent) =>
    setSelectMode((mode) => nextPreviewSelectMode(mode, event));
  const [commentsOpenState, setCommentsOpen] = useState(false);
  const comments =
    useQuery(
      api.previewComments.list,
      isActive && annotation?.chatId ? { chatId: annotation.chatId } : "skip",
    ) ?? [];
  const [sketchMode, setSketchMode] = useState(false);
  const canSketch = usePendingPreviewSnapshots() !== undefined;
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const floating = usePreviewMiniPlayer();
  const isFloating = floating?.entryKey === pathStorageKey;
  const popOutEnabled = usePopOutPreview();
  const miniPlayerSource =
    popOutEnabled &&
    miniPlayer !== undefined &&
    isDesktop &&
    sandboxId !== undefined
      ? { ...miniPlayer, sandboxId }
      : undefined;
  const iframeElement = usePreviewIframeElement(pathStorageKey);
  const screenshot = usePreviewScreenshot(iframeElement);
  const linkedComment = useLinkedPreviewComment({
    ready: isShown && isActive && sandboxId !== undefined && !isFloating,
    comments,
  });
  const commentsOpen = commentsOpenState || linkedComment.id !== null;
  const closeComments = () => {
    setCommentsOpen(false);
    linkedComment.clear();
  };
  const drawerShown =
    annotation !== undefined && commentsOpen && !sketchMode && !isFloating;
  const pins = usePreviewCommentPins({
    iframeElement,
    comments,
    shown: annotation !== undefined && !sketchMode && !isFloating,
    drawerOpen: drawerShown,
    onPinOpen: () => setCommentsOpen(true),
  });

  usePreviewToolbarBridge({
    iframeElement,
    panelRef: containerRef,
    shown: isShown && isActive && sandboxId !== undefined && !isFloating,
    state: {
      selectMode,
      selectEnabled: annotation !== undefined,
      commentsEnabled: annotation !== undefined,
      commentsActive: commentsOpen,
      commentCount: comments.filter((comment) => !isResolved(comment)).length,
      sketchEnabled: canSketch,
      sketchActive: sketchMode,
    },
    actions: {
      select: changeSelect,
      comments: () => (commentsOpen ? closeComments() : setCommentsOpen(true)),
      sketch: () => {
        setSketchMode(!sketchMode);
        changeSelect("exit");
      },
      screenshot: screenshot.capture,
    },
  });
  const fullscreenElement = useFullscreenElement();
  const [fullscreenRequested, setFullscreenRequested] = useState(false);
  if (fullscreenRequested && fullscreenElement === null) {
    setFullscreenRequested(false);
  }
  const isFullscreen =
    fullscreenRequested && fullscreenElement === document.documentElement;
  const toggleFullscreen = () => {
    if (document.fullscreenElement !== null) {
      void document.exitFullscreen();
      setFullscreenRequested(false);
      return;
    }
    void document.documentElement.requestFullscreen();
    setFullscreenRequested(true);
  };
  const viewportStorageKey = `${pathStorageKey}:viewport`;
  const [viewport, setViewport] = useSessionStorage<PreviewViewport>(
    viewportStorageKey,
    readStoredPreviewViewport(viewportStorageKey, `${pathStorageKey}:device`),
    {
      serializer: serializePreviewViewport,
      deserializer: parsePreviewViewport,
    },
  );
  const [aspectKey, setAspectKey] = useState(pathStorageKey);
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  if (aspectKey !== pathStorageKey) {
    setAspectKey(pathStorageKey);
    setAspectRatio(null);
  }
  const containStorageKey = `${pathStorageKey}:contain`;
  const [contain, setContain] = useSessionStorage(containStorageKey, false, {
    serializer: (value) => (value ? "1" : "0"),
    deserializer: (value) => value === "1",
  });
  const containSizeStorageKey = `${pathStorageKey}:contain-size`;
  const [containSize, setContainSize] = useSessionStorage(
    containSizeStorageKey,
    { width: 1280, height: 800 },
    {
      serializer: serializePreviewContainSize,
      deserializer: parsePreviewContainSize,
    },
  );
  const framedViewport: PreviewViewport = framedPreviewViewport(
    viewport,
    contain,
    containSize,
  );
  usePublishPreviewViewport(
    isActive && framedViewport.mode !== "fill"
      ? {
          width: framedViewport.width,
          height: framedViewport.height,
          label:
            framedViewport.mode === "preset"
              ? findPreviewViewportPreset(framedViewport.id)?.label
              : undefined,
        }
      : null,
  );
  const pathLoaded = path !== undefined;
  const previewPath = normalizePreviewPath(path ?? "/");

  const srcKey = `${previewInfo?.url ?? ""}|${pathStorageKey}|${iframeKey}|${pathLoaded}`;
  const buildSrc = () =>
    previewInfo && pathLoaded
      ? buildUrlWithPath(previewInfo.url, previewPath)
      : undefined;
  const [srcState, setSrcState] = useState<{
    key: string;
    src: string | undefined;
  }>(() => ({ key: srcKey, src: buildSrc() }));
  let iframeSrc = srcState.src;
  if (srcState.key !== srcKey) {
    iframeSrc = buildSrc();
    setSrcState({ key: srcKey, src: iframeSrc });
  }

  function handlePathChange(next: string) {
    onPathChange(normalizePreviewPath(next));
  }

  function openPreviewPage(pagePath: string) {
    if (!iframeElement || !previewInfo) return;
    const next = normalizePreviewPath(pagePath);
    onPathChange(next);
    navigatePreviewIframe(iframeElement, previewInfo.url, next);
  }

  const openCommentPage = useEffectEvent((pagePath: string) =>
    openPreviewPage(pagePath),
  );
  const commentIds = comments.map((comment) => comment.id).join(",");
  const takesCommentPages =
    isShown && isActive && !isFloating && iframeElement !== null && previewInfo !== null;
  useEffect(() => {
    if (!takesCommentPages) return;
    const ids = new Set(commentIds.split(","));
    return registerPreviewPageHandler({
      owns: (messageId) => ids.has(messageId),
      open: openCommentPage,
    });
  }, [takesCommentPages, commentIds]);

  function viewComment(comment: PreviewComment) {
    const onOtherPage =
      previewPagePathname(comment.pagePath) !== previewPagePathname(previewPath);
    if (onOtherPage) openPreviewPage(comment.pagePath);
    pins.reveal(comment, onOtherPage);
  }

  if (!isActive || !sandboxId) {
    return (
      <SandboxAsleepState
        icon={IconWorld}
        label={!isActive ? PREVIEW_ASLEEP_LABEL : PREVIEW_WAITING_LABEL}
        wake={!isActive ? { onStartSandbox, isSandboxStarting } : undefined}
      />
    );
  }

  function applyFraming(next: PreviewFramingChange) {
    setViewport(next.viewport);
    setContain(next.contain);
    setContainSize(next.containSize);
    if (next.resetAspectRatio) setAspectRatio(null);
  }

  function handleToggleDevice() {
    const rect = iframeElement?.getBoundingClientRect();
    applyFraming(
      togglePreviewDevice(
        { viewport, contain, containSize },
        rect ? { width: rect.width, height: rect.height } : null,
      ),
    );
  }

  function handleToggleContain() {
    applyFraming(togglePreviewContain({ viewport, contain, containSize }));
  }

  const popOut =
    miniPlayerSource !== undefined && iframeSrc !== undefined
      ? {
          active: isFloating,
          onToggle: () => {
            if (isFloating) {
              closePreviewMiniPlayer();
              return;
            }
            const fillBox = iframeElement?.getBoundingClientRect();
            openPreviewMiniPlayer({
              ...miniPlayerSource,
              entryKey: pathStorageKey,
              group: `${sandboxId}:${port}`,
              src: iframeSrc,
              epoch: iframeKey,
              mode: "manual",
              logicalSize: resolveMiniPlayerLogicalSize(
                framedViewport.mode === "fill"
                  ? null
                  : {
                      width: framedViewport.width,
                      height: framedViewport.height,
                    },
                fillBox
                  ? { width: fillBox.width, height: fillBox.height }
                  : null,
              ),
            });
          },
        }
      : undefined;
  const showPlaceholder = isFloating && floating.mode === "manual";

  return (
    <WebPreview
      ref={containerRef}
      tabIndex={-1}
      defaultUrl={iframeSrc ?? ""}
      className={cn(
        "h-full rounded-none border-0 outline-none",
        isFullscreen && "fixed inset-0 z-40 h-auto bg-background",
      )}
    >
      <PreviewPanelNavBar
        previewInfo={previewInfo}
        isLoading={isLoading}
        onRefresh={onRefresh}
        onRestartProxy={onRestartProxy}
        containerRef={containerRef}
        iframeElement={iframeElement}
        onToggleFullscreen={toggleFullscreen}
        port={port}
        onPortChange={onPortChange}
        portOptions={portOptions}
        externalHrefForPath={externalHrefForPath}
        previewPath={previewPath}
        onPathChange={handlePathChange}
        viewport={viewport}
        onToggleDevice={handleToggleDevice}
        contain={contain}
        onToggleContain={handleToggleContain}
        popOut={popOut}
        onStop={onStop}
      />
      <PreviewToolCallExecutor
        parentId={toolCallParentId}
        iframeElement={iframeElement}
      />
      {!showPlaceholder && viewport.mode !== "fill" ? (
        <PreviewDeviceToolbar
          viewport={viewport}
          aspectRatio={aspectRatio}
          onAspectRatioChange={setAspectRatio}
          onChange={setViewport}
          onFill={() => {
            setViewport(FILL_PREVIEW_VIEWPORT);
            setAspectRatio(null);
            setContain(false);
          }}
        />
      ) : null}
      {showPlaceholder ? (
        <PreviewFloatingPlaceholder />
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <PreviewViewportFrame
            viewport={framedViewport}
            aspectRatio={aspectRatio}
            onResize={(size) => {
              if (viewport.mode === "fill" && contain) {
                setContainSize(size);
                return;
              }
              setViewport({
                mode: "freeform",
                width: size.width,
                height: size.height,
              });
            }}
          >
            <PersistentPreviewBody
              entryKey={pathStorageKey}
              group={`${sandboxId}:${port}`}
              src={iframeSrc}
              epoch={iframeKey}
              covered={error !== null}
              miniPlayer={miniPlayerSource}
              logicalSize={
                framedViewport.mode === "fill"
                  ? null
                  : {
                      width: framedViewport.width,
                      height: framedViewport.height,
                    }
              }
              loading={
                isLoading && !previewInfo ? (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-secondary">
                    <Spinner size="lg" />
                  </div>
                ) : error ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                    <p className="text-sm text-destructive">{error}</p>
                    <Button size="sm" variant="secondary" onClick={onRefresh}>
                      <IconRefresh className="w-4 h-4" />
                      Retry
                    </Button>
                  </div>
                ) : undefined
              }
            />
          </PreviewViewportFrame>
          <PreviewWorkingPill working={evaWorking} />
          {selectMode !== "off" ? (
            <div
              aria-hidden
              ref={selectGlowRef}
              className="pointer-events-none absolute inset-0 z-20"
            />
          ) : null}
          {sketchMode ? (
            <PreviewSketchLayer
              iframeElement={iframeElement}
              onClose={() => setSketchMode(false)}
            />
          ) : null}
          {annotation ? (
            <PreviewAnnotationLayer
              mode={selectMode !== "off"}
              repoId={annotation.repoId}
              onCommentSent={() => changeSelect("commentSent")}
              onSubmit={annotation.submit}
            />
          ) : null}
          {drawerShown ? (
            <HostedPreviewCommentsDrawer
              iframeElement={iframeElement}
              chatId={annotation?.chatId}
              repoId={annotation?.repoId}
              comments={comments}
              detached={pins.detached}
              focus={pins.focus}
              previewPath={previewPath}
              onView={viewComment}
              onOpenPage={openPreviewPage}
              onSelectElement={() => changeSelect("drawer")}
              linkedThread={
                linkedComment.id === null
                  ? undefined
                  : { id: linkedComment.id, replyId: linkedComment.replyId ?? undefined }
              }
              onClose={closeComments}
            />
          ) : null}
          {pins.popover ? (
            <HostedPreviewCommentPopover
              iframeElement={iframeElement}
              chatId={annotation?.chatId}
              repoId={annotation?.repoId}
              popover={pins.popover}
              comments={comments}
              detached={pins.detached}
              previewPath={previewPath}
              onStep={pins.stepPopover}
              onExpand={() => setCommentsOpen(true)}
              onClose={pins.closePopover}
            />
          ) : null}
        </div>
      )}
    </WebPreview>
  );
}
