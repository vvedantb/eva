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
import { IconHandClick, IconMessage, IconX } from "@vvedantb/ui/icons";
import type { Id } from "@eva/backend";
import { usePortalTarget } from "@/lib/portalTarget";
import {
  CopyCommentLinkButton,
  PreviewCommentCard,
  previewCommentHref,
  type PreviewComment,
  usePreviewCommentLinks,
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
import {
  COMMENT_ORDER_KEYS,
  inCommentOrder,
} from "@eva/shared/commentOrder";
import {
  CommentOrderButton,
  useCommentOrder,
} from "@/lib/components/comments/CommentOrderButton";
import { ThreadView } from "@/lib/components/comments/ThreadView";
import { useDeletePreviewComment } from "./useDeletePreviewComment";
import type { PreviewBox } from "./useIframeBox";
import type { PinFocus } from "./pinTargets";

const DRAWER_INSET = PREVIEW_COMMENTS_DRAWER.insetPx;

const pagePathname = previewPagePathname;
const groupByPage = groupPreviewCommentsByPage<PreviewComment>;

export const isResolved = isPreviewCommentResolved;

export interface PreviewCommentsDrawerSize {
  width: number;
  height: number;
  setWidth: (widthPx: number) => void;
  setHeight: (heightPx: number) => void;
  offset: PreviewCommentsDrawerOffset;
  setOffset: (offset: PreviewCommentsDrawerOffset) => void;
}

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

export function PreviewCommentsDrawer({
  box,
  size,
  chatId,
  repoId,
  comments,
  detached,
  focus,
  linkedThread,
  previewPath,
  selectShortcut,
  onView,
  onOpenPage,
  onSelectElement,
  onClose,
}: {
  box: PreviewBox;
  size: PreviewCommentsDrawerSize;
  chatId: Id<"sessionChats"> | undefined;
  repoId: Id<"githubRepos"> | undefined;
  comments: readonly PreviewComment[];
  detached: ReadonlySet<string>;
  focus: PinFocus | null;
  linkedThread?: { id: string; replyId?: string };
  previewPath: string;
  selectShortcut: ReactNode;
  onView: (comment: PreviewComment) => void;
  onOpenPage: (pagePath: string) => void;
  onSelectElement: () => void;
  onClose: () => void;
}) {
  const portalTarget = usePortalTarget();
  const links = usePreviewCommentLinks(chatId);
  const { requestDelete, deleteDialog } = useDeletePreviewComment();
  const [scope, setScope] = useState<"page" | "all">("all");
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [order, setOrder] = useCommentOrder(COMMENT_ORDER_KEYS.previewComments);
  const [view, setView] = useState<PreviewCommentsView>(
    linkedThread ? { kind: "thread", id: linkedThread.id } : { kind: "list" },
  );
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
  const shown = inCommentOrder(withStatus.filter(inScope), order);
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
  const drawerRef = useRef<HTMLDivElement>(null);
  const showView = (next: PreviewCommentsView) => {
    drawerRef.current?.focus({ preventScroll: true });
    setView(next);
  };
  const openThread = (id: string) => showView({ kind: "thread", id });
  const listScrollTop = useRef(0);
  const returnToThreadId = useRef<string | null>(null);
  const restoreListScroll = (node: HTMLDivElement | null) => {
    if (!node) return;
    node.scrollTop = listScrollTop.current;
    const threadId = returnToThreadId.current;
    returnToThreadId.current = null;
    if (!threadId) return;
    const card = [...node.querySelectorAll("[data-comment-id]")].find(
      (element) => element.getAttribute("data-comment-id") === threadId,
    );
    card?.scrollIntoView({ block: "nearest" });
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
      ref={drawerRef}
      tabIndex={-1}
      data-testid="preview-comments-drawer"
      onPointerDown={onDragStart}
      onPointerMove={onDragMove}
      onPointerUp={onDragEnd}
      onPointerCancel={onDragEnd}
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-surface bg-background smooth-shadow-ring-lg outline-none"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        if (threadComment) showView({ kind: "list" });
        else onClose();
      }}
    >
      {threadComment ? (
        <ThreadView
          key={threadComment.id}
          rootId={threadComment.id}
          repoId={repoId}
          active
          linkHref={(replyId) => previewCommentHref(links, threadComment.id, replyId)}
          linkedReplyId={
            linkedThread?.id === threadComment.id ? linkedThread.replyId : undefined
          }
          detached={detached.has(threadComment.id)}
          dragHandle
          actions={<CopyCommentLinkButton linkHref={previewCommentHref(links, threadComment.id)} />}
          previous={previewThreadStep(threadIds, threadComment.id, -1)}
          next={previewThreadStep(threadIds, threadComment.id, 1)}
          onBack={() => {
            returnToThreadId.current = threadComment.id;
            showView({ kind: "list" });
          }}
          onView={viewComment}
          onDelete={requestDelete}
          onStep={(id) => {
            const target = comments.find((comment) => comment.id === id);
            if (target?.kind === "message") openThread(target.id);
          }}
          {...(pagePathname(threadComment.pagePath) === currentPage
            ? {}
            : { onOpenPage })}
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
                  <IconHandClick size={14} aria-hidden />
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
        {links ? (
          <a
            href={links.chatUrl}
            target="_blank"
            rel="noreferrer"
            className="flex min-w-0 items-center gap-1.5 px-3 pb-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <IconMessage className="size-3.5 shrink-0" aria-hidden />
            <span className="shrink-0">{PREVIEW_COMMENTS_COPY.sendsTo}</span>
            <span className="truncate text-foreground">{links.chatTitle}</span>
          </a>
        ) : null}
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
          <div className="flex w-full flex-wrap items-center justify-between gap-1.5">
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
            {shown.length > 1 ? (
              <CommentOrderButton order={order} onChange={setOrder} />
            ) : null}
          </div>
        </div>
        <div
          ref={restoreListScroll}
          onScroll={(event) => {
            listScrollTop.current = event.currentTarget.scrollTop;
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
                        linkHref={previewCommentHref(links, comment.id)}
                        onView={viewComment}
                        onDelete={requestDelete}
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
    {deleteDialog}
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
