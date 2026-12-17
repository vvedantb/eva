import { useState } from "react";
import { createPortal } from "react-dom";
import {
  Button,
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
import type { Id } from "@eva/backend";
import {
  groupPreviewCommentsByPage,
  isPreviewCommentResolved,
  PREVIEW_COMMENTS_COPY,
  previewPagePathname,
  previewThreadStep,
  type PreviewCommentsView,
} from "@eva/shared/previewComments";
import { PreviewCommentThread } from "./PreviewCommentThread";
import { useIframeBox, type IframeBox } from "./useIframeBox";
import type { PinFocus } from "./usePreviewCommentPins";

const DRAWER_MAX_WIDTH = 320;
const DRAWER_MAX_SHARE = 0.62;

/** The drawer's width over an iframe box; the action bar centres beside it. */
export function previewCommentsDrawerWidth(box: IframeBox): number {
  return Math.min(DRAWER_MAX_WIDTH, Math.round(box.width * DRAWER_MAX_SHARE));
}

const DRAWER_INSET = 8;

const pagePathname = previewPagePathname;
const groupByPage = groupPreviewCommentsByPage<PreviewComment>;

/** Done: someone marked it resolved. Queued comments are always open. */
export const isResolved = isPreviewCommentResolved;

/**
 * Lists the chat's top-level preview comments over the right of the preview,
 * and swaps to one comment's thread in place. A body portal on the iframe box,
 * like the action bar: the iframe paints in the fixed z-40 host overlay, above
 * the pane.
 */
export function PreviewCommentsDrawer({
  iframeElement,
  comments,
  detached,
  focus,
  previewPath,
  onViewInChat,
  onOpenPage,
  onSelectElement,
  onClose,
}: {
  iframeElement: HTMLIFrameElement | null;
  comments: readonly PreviewComment[];
  detached: ReadonlySet<string>;
  focus: PinFocus | null;
  previewPath: string;
  onViewInChat: (messageId: Id<"messages">) => void;
  onOpenPage: (pagePath: string) => void;
  onSelectElement: () => void;
  onClose: () => void;
}) {
  const box = useIframeBox(iframeElement);
  if (!box || box.width === 0 || box.height === 0) return null;
  return (
    <DrawerPanel
      box={box}
      comments={comments}
      detached={detached}
      focus={focus}
      previewPath={previewPath}
      onViewInChat={onViewInChat}
      onOpenPage={onOpenPage}
      onSelectElement={onSelectElement}
      onClose={onClose}
    />
  );
}

function DrawerPanel({
  box,
  comments,
  detached,
  focus,
  previewPath,
  onViewInChat,
  onOpenPage,
  onSelectElement,
  onClose,
}: {
  box: IframeBox;
  comments: readonly PreviewComment[];
  detached: ReadonlySet<string>;
  focus: PinFocus | null;
  previewPath: string;
  onViewInChat: (messageId: Id<"messages">) => void;
  onOpenPage: (pagePath: string) => void;
  onSelectElement: () => void;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<"page" | "all">("all");
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [view, setView] = useState<PreviewCommentsView>({ kind: "list" });
  const [shownFocus, setShownFocus] = useState(focus);
  if (focus && focus !== shownFocus) {
    setShownFocus(focus);
    setStatus("open");
    setView({ kind: "list" });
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
  const width = previewCommentsDrawerWidth(box);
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

  return createPortal(
    <div
      data-testid="preview-comments-drawer"
      className="fixed z-50 flex flex-col overflow-hidden rounded-surface bg-background smooth-shadow-ring-lg"
      style={{
        left: box.left + box.width - width - DRAWER_INSET,
        top: box.top + DRAWER_INSET,
        width,
        height: box.height - DRAWER_INSET * 2,
      }}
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
          previous={previewThreadStep(threadIds, threadComment.id, -1)}
          next={previewThreadStep(threadIds, threadComment.id, 1)}
          onBack={() => setView({ kind: "list" })}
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
                        onViewInChat={onViewInChat}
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
    </div>,
    document.body,
  );
}
