// oxlint-disable-next-line no-restricted-imports -- The drawer syncs its width to the preview iframe over postMessage, an external system.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Group, Panel, Separator, type Layout } from "react-resizable-panels";
import { useLocalStorage } from "usehooks-ts";
import {
  Button,
  ImageLightbox,
  ListEnter,
  Tabs,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vvedantb/ui";
import { IconClick, IconX } from "@tabler/icons-react";
import { ShortcutKbd } from "@/lib/components/ui/Kbd";
import {
  PreviewCommentCard,
  type PreviewComment,
} from "./PreviewCommentCard";
import {
  groupPreviewCommentsByPage,
  isPreviewCommentResolved,
  PREVIEW_COMMENTS_COPY,
  previewPagePathname,
  previewThreadStep,
  type PreviewCommentsView,
} from "@eva/shared/previewComments";
import {
  clampPreviewCommentsDrawerHeight,
  clampPreviewCommentsDrawerWidth,
  PREVIEW_COMMENTS_DRAWER,
  previewCommentsDrawerMaxHeight,
  previewCommentsDrawerMaxWidth,
  previewCommentsDrawerMinHeight,
  previewCommentsDrawerMinWidth,
  previewCommentsDrawerReserve,
  storedPreviewCommentsDrawerHeight,
} from "@eva/shared/previewOverlay";
import { PREVIEW_FRAME_MESSAGE } from "@eva/shared/previewFrameMessages";
import {
  BOTTOM_PANEL_ID,
  LEFT_PANEL_ID,
  RIGHT_PANEL_ID,
  TOP_PANEL_ID,
} from "@/lib/hooks/usePersistentPanelSize";
import { isFromFrame, postToFrame } from "@/lib/utils/frameMessaging";
import { PreviewCommentThread } from "./PreviewCommentThread";
import { useIframeBox, type IframeBox } from "./useIframeBox";
import type { PinFocus } from "./usePreviewCommentPins";

const DRAWER_INSET = PREVIEW_COMMENTS_DRAWER.insetPx;

const pagePathname = previewPagePathname;
const groupByPage = groupPreviewCommentsByPage<PreviewComment>;

/** Done: someone marked it resolved. Queued comments are always open. */
export const isResolved = isPreviewCommentResolved;

/**
 * Lists the chat's top-level preview comments over the right of the preview,
 * and swaps to one comment's thread in place. A body portal on the iframe box:
 * the iframe paints in the fixed z-40 host overlay, above the pane. The person
 * drags its left edge to change the width and its bottom edge to change the
 * height; both are kept per browser.
 *
 * The toolbar lives inside the iframe, so no z-index here can lift it above
 * this portal. The drawer instead tells the page how much of its right edge it
 * covers, and the toolbar keeps left of that.
 */
export function PreviewCommentsDrawer({
  iframeElement,
  comments,
  detached,
  focus,
  previewPath,
  onView,
  onOpenPage,
  onSelectElement,
  onClose,
}: {
  iframeElement: HTMLIFrameElement | null;
  comments: readonly PreviewComment[];
  detached: ReadonlySet<string>;
  focus: PinFocus | null;
  previewPath: string;
  onView: (comment: PreviewComment) => void;
  onOpenPage: (pagePath: string) => void;
  onSelectElement: () => void;
  onClose: () => void;
}) {
  const box = useIframeBox(iframeElement);
  const [storedWidth, setStoredWidth] = useLocalStorage<number>(
    PREVIEW_COMMENTS_DRAWER.storageKey,
    PREVIEW_COMMENTS_DRAWER.defaultPx,
  );
  const [storedHeight, setStoredHeight] = useLocalStorage<number>(
    PREVIEW_COMMENTS_DRAWER.heightStorageKey,
    0,
  );
  const width = box
    ? clampPreviewCommentsDrawerWidth(storedWidth, box.width)
    : 0;
  useToolbarDrawerInset(iframeElement, box, width);
  if (!box || box.width === 0 || box.height === 0) return null;
  return (
    <DrawerPanel
      box={box}
      width={width}
      onWidthChange={setStoredWidth}
      height={clampPreviewCommentsDrawerHeight(storedHeight, box.height)}
      onHeightChange={(heightPx) =>
        setStoredHeight(storedPreviewCommentsDrawerHeight(heightPx, box.height))
      }
      comments={comments}
      detached={detached}
      focus={focus}
      previewPath={previewPath}
      onView={onView}
      onOpenPage={onOpenPage}
      onSelectElement={onSelectElement}
      onClose={onClose}
    />
  );
}

function useToolbarDrawerInset(
  iframeElement: HTMLIFrameElement | null,
  box: IframeBox | null,
  width: number,
) {
  const scale =
    box && iframeElement && box.width > 0
      ? iframeElement.clientWidth / box.width
      : 1;
  const inset =
    width > 0 ? Math.round(previewCommentsDrawerReserve(width) * scale) : 0;
  useEffect(() => {
    if (!iframeElement) return;
    const frame = iframeElement;
    const send = (value: number) =>
      postToFrame(frame, {
        type: PREVIEW_FRAME_MESSAGE.toolbarDrawerInset,
        inset: value,
      });
    send(inset);
    function onMessage(event: MessageEvent) {
      if (!isFromFrame(event, frame)) return;
      if (typeof event.data !== "object" || event.data === null) return;
      if (Reflect.get(event.data, "type") === PREVIEW_FRAME_MESSAGE.annotateReady) {
        send(inset);
      }
    }
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      send(0);
    };
  }, [iframeElement, inset]);
}

function DrawerPanel({
  box,
  width,
  onWidthChange,
  height,
  onHeightChange,
  comments,
  detached,
  focus,
  previewPath,
  onView,
  onOpenPage,
  onSelectElement,
  onClose,
}: {
  box: IframeBox;
  width: number;
  onWidthChange: (widthPx: number) => void;
  height: number;
  onHeightChange: (heightPx: number) => void;
  comments: readonly PreviewComment[];
  detached: ReadonlySet<string>;
  focus: PinFocus | null;
  previewPath: string;
  onView: (comment: PreviewComment) => void;
  onOpenPage: (pagePath: string) => void;
  onSelectElement: () => void;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<"page" | "all">("all");
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [view, setView] = useState<PreviewCommentsView>({ kind: "list" });
  const resizedRef = useRef(false);
  const [shownFocus, setShownFocus] = useState(focus);
  if (focus && focus !== shownFocus) {
    setShownFocus(focus);
    setStatus("open");
    const focused = comments.find((comment) => comment.id === focus.id);
    setView(
      focused?.kind === "message"
        ? { kind: "thread", id: focus.id }
        : { kind: "list" },
    );
  }
  const currentPage = pagePathname(previewPath);
  const inScope = (comment: PreviewComment) =>
    scope === "all" || pagePathname(comment.pagePath) === currentPage;
  const inStatus = (comment: PreviewComment) =>
    isResolved(comment) === (status === "resolved");
  const withStatus = comments.filter(inStatus);
  const withScope = comments.filter(inScope);
  const onPageCount = withStatus.filter(
    (comment) => pagePathname(comment.pagePath) === currentPage,
  ).length;
  const resolvedCount = withScope.filter(isResolved).length;
  const shown = withStatus.filter(inScope);
  const groups =
    scope === "all"
      ? groupByPage(shown)
      : [{ pagePath: currentPage, comments: shown }];
  const threadIds = groups.flatMap((group) =>
    group.comments.flatMap((comment) =>
      comment.kind === "message" ? [comment.id] : [],
    ),
  );
  const threadComment =
    view.kind === "thread"
      ? comments.find(
          (comment): comment is Extract<PreviewComment, { kind: "message" }> =>
            comment.kind === "message" && comment.id === view.id,
        )
      : undefined;
  const openThread = (id: string) => setView({ kind: "thread", id });
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const viewComment = (comment: PreviewComment) => {
    onView(comment);
    if (detached.has(comment.id) && comment.snapshotUrl) {
      setScreenshot(comment.snapshotUrl);
    }
  };

  const groupWidth = box.width - DRAWER_INSET * 2;
  const onLayoutChanged = (layout: Layout) => {
    if (!resizedRef.current) return;
    resizedRef.current = false;
    const share = layout[RIGHT_PANEL_ID];
    if (share === undefined || !Number.isFinite(share)) return;
    onWidthChange(
      clampPreviewCommentsDrawerWidth((share / 100) * groupWidth, box.width),
    );
  };
  const markResized = () => {
    resizedRef.current = true;
  };
  const groupHeight = box.height - DRAWER_INSET * 2;
  const heightResizedRef = useRef(false);
  const onHeightLayoutChanged = (layout: Layout) => {
    if (!heightResizedRef.current) return;
    heightResizedRef.current = false;
    const share = layout[TOP_PANEL_ID];
    if (share === undefined || !Number.isFinite(share)) return;
    onHeightChange(
      clampPreviewCommentsDrawerHeight((share / 100) * groupHeight, box.height),
    );
  };
  const markHeightResized = () => {
    heightResizedRef.current = true;
  };

  return createPortal(
    <Group
      orientation="horizontal"
      className="pointer-events-none fixed z-50"
      style={{
        left: box.left + DRAWER_INSET,
        top: box.top + DRAWER_INSET,
        width: groupWidth,
        height: groupHeight,
        overflow: "visible",
      }}
      onLayoutChanged={onLayoutChanged}
    >
      <Panel id={LEFT_PANEL_ID} />
      <Separator
        aria-label={PREVIEW_COMMENTS_DRAWER.resizeLabel}
        className="pointer-events-auto relative w-px transition-colors hover:bg-primary/50 focus-visible:bg-primary/50 focus-visible:outline-none data-[separator=active]:bg-primary data-[separator=active]:transition-none"
        onPointerDown={markResized}
        onKeyDown={markResized}
      >
        <div aria-hidden className="absolute inset-y-0 -left-1.5 w-3" />
      </Separator>
      <Panel
        id={RIGHT_PANEL_ID}
        defaultSize={`${width}px`}
        minSize={`${previewCommentsDrawerMinWidth(box.width)}px`}
        maxSize={`${previewCommentsDrawerMaxWidth(box.width)}px`}
        groupResizeBehavior="preserve-pixel-size"
        className="flex flex-col"
        style={{ overflow: "visible" }}
      >
      <Group
        orientation="vertical"
        className="min-h-0 flex-1"
        style={{ overflow: "visible" }}
        onLayoutChanged={onHeightLayoutChanged}
      >
      <Panel
        id={TOP_PANEL_ID}
        defaultSize={`${height}px`}
        minSize={`${previewCommentsDrawerMinHeight(box.height)}px`}
        maxSize={`${previewCommentsDrawerMaxHeight(box.height)}px`}
        groupResizeBehavior="preserve-pixel-size"
        className="pointer-events-auto flex flex-col"
        style={{ overflow: "visible" }}
      >
    <div
      data-testid="preview-comments-drawer"
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-surface bg-background smooth-shadow-ring-lg"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        if (threadComment) setView({ kind: "list" });
        else onClose();
      }}
    >
      {threadComment ? (
        <PreviewCommentThread
          key={threadComment.id}
          comment={threadComment}
          detached={detached.has(threadComment.id)}
          steps={{
            previous: previewThreadStep(threadIds, threadComment.id, -1),
            next: previewThreadStep(threadIds, threadComment.id, 1),
            onBack: () => setView({ kind: "list" }),
            onStep: (id) => {
              const target = comments.find((comment) => comment.id === id);
              if (target?.kind === "message") openThread(target.id);
            },
          }}
          onOpenPage={
            pagePathname(threadComment.pagePath) === currentPage
              ? undefined
              : (comment) => onOpenPage(comment.pagePath)
          }
          onClose={onClose}
        />
      ) : (
        <>
        <div className="flex items-center justify-between gap-2 px-3 pt-2 pb-1">
          <span className="text-sm font-medium">{PREVIEW_COMMENTS_COPY.title}</span>
          <div className="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="sm:size-6"
                  aria-label={PREVIEW_COMMENTS_COPY.selectElement}
                  onClick={onSelectElement}
                >
                  <IconClick size={14} aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent className="flex items-center gap-2">
                {PREVIEW_COMMENTS_COPY.selectElement}
                <ShortcutKbd id="previewSelectElement" />
              </TooltipContent>
            </Tooltip>
            <Button
              size="icon-sm"
              variant="ghost"
              className="sm:size-6"
              aria-label={PREVIEW_COMMENTS_COPY.close}
              onClick={onClose}
            >
              <IconX size={14} aria-hidden />
            </Button>
          </div>
        </div>
        <div className="flex flex-col items-start gap-1.5 px-3 pb-1.5">
          <Tabs
            value={scope}
            onValueChange={(value) => {
              if (value === "page" || value === "all") setScope(value);
            }}
          >
            <TabsList
              size="sm"
              variant="segmented"
              aria-label="Which pages"
            >
              <TabsTrigger value="page">On this page ({onPageCount})</TabsTrigger>
              <TabsTrigger value="all">
                All comments ({withStatus.length})
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Tabs
            value={status}
            onValueChange={(value) => {
              if (value === "open" || value === "resolved") setStatus(value);
            }}
          >
            <TabsList
              size="sm"
              variant="segmented"
              aria-label="Open or resolved"
            >
              <TabsTrigger value="open">
                Open ({withScope.length - resolvedCount})
              </TabsTrigger>
              <TabsTrigger value="resolved">Resolved ({resolvedCount})</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <div className="scrollbar scroll-fade flex-1 overflow-y-auto p-3">
          {shown.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              {status === "resolved"
                ? PREVIEW_COMMENTS_COPY.noResolved
                : scope === "page"
                  ? PREVIEW_COMMENTS_COPY.noOpenOnPage
                  : PREVIEW_COMMENTS_COPY.noOpen}
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {groups.map((group) => (
                <section key={group.pagePath} className="flex flex-col gap-2">
                  {scope === "all" ? (
                    <h3 className="truncate px-0.5 font-mono text-2xs text-muted-foreground">
                      {group.pagePath === currentPage ? (
                        group.pagePath
                      ) : (
                        <Button
                          type="button"
                          variant="link"
                          size="xs"
                          className="h-auto max-w-full justify-start truncate p-0 font-mono text-2xs font-normal text-muted-foreground underline-offset-2 hover:text-foreground"
                          onClick={() => onOpenPage(group.pagePath)}
                        >
                          {group.pagePath}
                        </Button>
                      )}
                    </h3>
                  ) : null}
                  {group.comments.map((comment, index) => (
                    <ListEnter key={comment.id} index={index} fast>
                      <PreviewCommentCard
                        comment={comment}
                        detached={detached.has(comment.id)}
                        onView={viewComment}
                        onOpenThread={openThread}
                      />
                    </ListEnter>
                  ))}
                </section>
              ))}
            </div>
          )}
        </div>
        </>
      )}
    </div>
    <ImageLightbox
      images={screenshot ? [{ url: screenshot, alt: "Comment screenshot" }] : []}
      index={screenshot ? 0 : null}
      onIndexChange={() => {}}
      onClose={() => setScreenshot(null)}
    />
      </Panel>
      <Separator
        aria-label={PREVIEW_COMMENTS_DRAWER.heightResizeLabel}
        className="pointer-events-auto relative h-px transition-colors hover:bg-primary/50 focus-visible:bg-primary/50 focus-visible:outline-none data-[separator=active]:bg-primary data-[separator=active]:transition-none"
        onPointerDown={markHeightResized}
        onKeyDown={markHeightResized}
      >
        <div aria-hidden className="absolute inset-x-0 -top-1.5 h-3" />
      </Separator>
      <Panel id={BOTTOM_PANEL_ID} />
      </Group>
      </Panel>
    </Group>,
    document.body,
  );
}
