import { useRef, useState, type PointerEvent, type ReactNode } from "react";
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
import type { Id } from "@eva/backend";
import { usePortalTarget } from "@/lib/portalTarget";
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
  clampPreviewCommentsDrawerOffset,
  clampPreviewCommentsDrawerWidth,
  type PreviewCommentsDrawerOffset,
  PREVIEW_COMMENTS_DRAWER,
  previewCommentsDrawerMaxHeight,
  previewCommentsDrawerMaxWidth,
  previewCommentsDrawerMinHeight,
  previewCommentsDrawerMinWidth,
  storedPreviewCommentsDrawerHeight,
} from "@eva/shared/previewOverlay";
import {
  BOTTOM_PANEL_ID,
  LEFT_PANEL_ID,
  RIGHT_PANEL_ID,
  TOP_PANEL_ID,
} from "@/lib/hooks/usePersistentPanelSize";
import { PreviewCommentThread } from "./PreviewCommentThread";
import type { PreviewBox } from "./useIframeBox";
import type { PinFocus } from "./pinTargets";

const DRAWER_INSET = PREVIEW_COMMENTS_DRAWER.insetPx;

const pagePathname = previewPagePathname;
const groupByPage = groupPreviewCommentsByPage<PreviewComment>;

/** Done: someone marked it resolved. Queued comments are always open. */
export const isResolved = isPreviewCommentResolved;

/** The drawer's stored width and height, clamped to the preview box. */
export interface PreviewCommentsDrawerSize {
  width: number;
  height: number;
  setWidth: (widthPx: number) => void;
  setHeight: (heightPx: number) => void;
  offset: PreviewCommentsDrawerOffset;
  setOffset: (offset: PreviewCommentsDrawerOffset) => void;
}

/**
 * The drawer size the person last dragged to, kept per browser and clamped to
 * `box`. The host owns it, so it can keep the toolbar left of the drawer.
 */
export function usePreviewCommentsDrawerSize(
  box: PreviewBox | null,
): PreviewCommentsDrawerSize {
  const [storedWidth, setStoredWidth] = useLocalStorage<number>(
    PREVIEW_COMMENTS_DRAWER.storageKey,
    PREVIEW_COMMENTS_DRAWER.defaultPx,
  );
  const [storedHeight, setStoredHeight] = useLocalStorage<number>(
    PREVIEW_COMMENTS_DRAWER.heightStorageKey,
    0,
  );
  const [storedX, setStoredX] = useLocalStorage<number>(
    PREVIEW_COMMENTS_DRAWER.offsetXStorageKey,
    0,
  );
  const [storedY, setStoredY] = useLocalStorage<number>(
    PREVIEW_COMMENTS_DRAWER.offsetYStorageKey,
    0,
  );
  const boxWidth = box?.width ?? 0;
  const boxHeight = box?.height ?? 0;
  const width = box ? clampPreviewCommentsDrawerWidth(storedWidth, boxWidth) : 0;
  const height = box
    ? clampPreviewCommentsDrawerHeight(storedHeight, boxHeight)
    : 0;
  return {
    width,
    height,
    offset: clampPreviewCommentsDrawerOffset(
      { x: storedX, y: storedY },
      boxWidth,
      boxHeight,
      width,
      height,
    ),
    setOffset: (offset) => {
      setStoredX(offset.x);
      setStoredY(offset.y);
    },
    setWidth: setStoredWidth,
    setHeight: (heightPx) =>
      setStoredHeight(storedPreviewCommentsDrawerHeight(heightPx, boxHeight)),
  };
}

/**
 * Lists the chat's top-level preview comments over the right of the preview
 * box, and swaps to one comment's thread in place. A portal into the portal
 * target, fixed over `box`. The person drags its left edge to change the width
 * and its bottom edge to change the height (`size`).
 *
 * The toolbar lives in the page, so no z-index here can lift it above the
 * drawer; the host tells the page how much of its right edge the drawer
 * covers (`previewCommentsDrawerReserve`), and the toolbar keeps left of that.
 */
export function PreviewCommentsDrawer({
  box,
  size,
  repoId,
  comments,
  detached,
  focus,
  previewPath,
  selectShortcut,
  onView,
  onOpenPage,
  onSelectElement,
  onClose,
}: {
  box: PreviewBox;
  size: PreviewCommentsDrawerSize;
  repoId: Id<"githubRepos"> | undefined;
  comments: readonly PreviewComment[];
  detached: ReadonlySet<string>;
  focus: PinFocus | null;
  previewPath: string;
  selectShortcut: ReactNode;
  onView: (comment: PreviewComment) => void;
  onOpenPage: (pagePath: string) => void;
  onSelectElement: () => void;
  onClose: () => void;
}) {
  const portalTarget = usePortalTarget();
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
  const listScroll = useRef({ top: 0, lastThreadId: null as string | null });
  if (threadComment) listScroll.current.lastThreadId = threadComment.id;
  // The list unmounts while a thread is open: put it back where it was, with
  // the last-open thread's card in view. Memory only, per drawer instance.
  const restoreListScroll = (node: HTMLDivElement | null) => {
    if (!node) return;
    const saved = listScroll.current;
    node.scrollTop = saved.top;
    const card = saved.lastThreadId
      ? [...node.querySelectorAll("[data-comment-id]")].find(
          (el) => el.getAttribute("data-comment-id") === saved.lastThreadId,
        )
      : undefined;
    card?.scrollIntoView({ block: "nearest" });
    saved.lastThreadId = null;
  };
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const viewComment = (comment: PreviewComment) => {
    onView(comment);
    if (detached.has(comment.id) && comment.snapshotUrl) {
      setScreenshot(comment.snapshotUrl);
    }
  };

  const { offset } = size;
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    from: PreviewCommentsDrawerOffset;
  } | null>(null);
  const onDragStart = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    const handle = event.target.closest("[data-drawer-drag]");
    if (!handle || event.target.closest("button, a, input, textarea")) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      from: offset,
    };
  };
  const onDragMove = (event: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    size.setOffset(
      clampPreviewCommentsDrawerOffset(
        {
          x: drag.from.x - (event.clientX - drag.startX),
          y: drag.from.y + (event.clientY - drag.startY),
        },
        box.width,
        box.height,
        size.width,
        size.height,
      ),
    );
  };
  const onDragEnd = (event: PointerEvent<HTMLElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };
  const groupWidth = box.width - DRAWER_INSET * 2;
  const onLayoutChanged = (layout: Layout) => {
    if (!resizedRef.current) return;
    resizedRef.current = false;
    const share = layout[RIGHT_PANEL_ID];
    if (share === undefined || !Number.isFinite(share)) return;
    size.setWidth(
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
    size.setHeight(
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
        transform: `translate(${-offset.x}px, ${offset.y}px)`,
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
        defaultSize={`${size.width}px`}
        minSize={`${previewCommentsDrawerMinWidth(box.width)}px`}
        maxSize={`${Math.min(previewCommentsDrawerMaxWidth(box.width), groupWidth - offset.x)}px`}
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
        defaultSize={`${size.height}px`}
        minSize={`${previewCommentsDrawerMinHeight(box.height)}px`}
        maxSize={`${previewCommentsDrawerMaxHeight(box.height) - offset.y}px`}
        groupResizeBehavior="preserve-pixel-size"
        className="pointer-events-auto flex flex-col"
        style={{ overflow: "visible" }}
      >
    <div
      data-testid="preview-comments-drawer"
      onPointerDown={onDragStart}
      onPointerMove={onDragMove}
      onPointerUp={onDragEnd}
      onPointerCancel={onDragEnd}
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
          repoId={repoId}
          comment={threadComment}
          detached={detached.has(threadComment.id)}
          previous={previewThreadStep(threadIds, threadComment.id, -1)}
          next={previewThreadStep(threadIds, threadComment.id, 1)}
          onBack={() => setView({ kind: "list" })}
          onView={viewComment}
          onStep={(id) => {
            const target = comments.find((comment) => comment.id === id);
            if (target?.kind === "message") openThread(target.id);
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
        <div
          data-drawer-drag
          className="flex cursor-grab touch-none items-center justify-between gap-2 px-3 pt-2 pb-1 active:cursor-grabbing"
        >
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
                {selectShortcut}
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
        <div
          ref={restoreListScroll}
          onScroll={(event) => {
            listScroll.current.top = event.currentTarget.scrollTop;
          }}
          className="scrollbar scroll-fade flex-1 overflow-y-auto p-3"
        >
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
    portalTarget,
  );
}
