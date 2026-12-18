import { Activity, useState, useSyncExternalStore } from "react";
import { AnimatePresence } from "motion/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { parsePreviewCommentAnchor } from "@eva/shared/previewComments";
import {
  clampPreviewCommentsDrawerWidth,
  type PreviewCommentsDrawerOffset,
} from "@eva/shared/previewOverlay";
import { PREVIEW_SELECT_ELEMENT_DEFAULT_HOTKEY } from "@eva/shared/previewFrameMessages";
import type { PreviewCommentsUiHost } from "@eva/shared/previewCommentsUi";
import type { PromptInputMessage } from "@vvedantb/ui";
import { AnnotationCommentCard } from "@/lib/components/previewComments/AnnotationCommentCard";
import { placeAnnotationCard } from "@/lib/components/previewComments/cardPlacement";
import { PreviewCommentPopover } from "@/lib/components/previewComments/PreviewCommentPopover";
import {
  PreviewCommentsDrawer,
  usePreviewCommentsDrawerSize,
} from "@/lib/components/previewComments/PreviewCommentsDrawer";
import type { PreviewComment } from "@/lib/components/previewComments/PreviewCommentCard";
import type { PreviewBox } from "@/lib/components/previewComments/useIframeBox";
import { Kbd } from "@/lib/components/ui/KeyCap";
import {
  describeFailedAttachments,
  useUploadChatAttachments,
} from "@/lib/components/chat/imageAttachments";
import type { EmbedCard, EmbedStore } from "./embedStore";
import { TOKEN_CHAT_ID as TOKEN_CHAT, TOKEN_REPO_ID as TOKEN_REPO } from "./tokenConvexClient";


function subscribeResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function useViewportBox(): PreviewBox {
  const width = useSyncExternalStore(subscribeResize, () => window.innerWidth);
  const height = useSyncExternalStore(subscribeResize, () => window.innerHeight);
  return { left: 0, top: 0, width, height, scale: 1 };
}

function pagePath() {
  return window.location.pathname + window.location.search;
}

/**
 * Eva's comment card, drawer and pin popover over a direct sandbox link, in a
 * shadow root. The page script drives it through `store`; `host` is how it
 * calls back. Without a session (`hasSession` false) only the card shows, in
 * copy mode.
 */
export function EmbedRoot({
  store,
  host,
  hasSession,
}: {
  store: EmbedStore;
  host: PreviewCommentsUiHost;
  hasSession: boolean;
}) {
  const state = useSyncExternalStore(store.subscribe, store.get);
  const box = useViewportBox();
  const overlay = state.overlay;
  const comments =
    useQuery(
      api.previewComments.list,
      hasSession && overlay.kind !== "closed" ? { chatId: TOKEN_CHAT } : "skip",
    ) ?? [];
  const storedSize = usePreviewCommentsDrawerSize(box);
  const reportWidth = (widthPx: number, offset: PreviewCommentsDrawerOffset) =>
    host.onDrawerWidth(offset.x === 0 ? widthPx : 0);
  const size = {
    ...storedSize,
    setWidth: (widthPx: number) => {
      storedSize.setWidth(widthPx);
      reportWidth(
        clampPreviewCommentsDrawerWidth(widthPx, box.width),
        storedSize.offset,
      );
    },
    setOffset: (offset: PreviewCommentsDrawerOffset) => {
      storedSize.setOffset(offset);
      reportWidth(storedSize.width, offset);
    },
  };

  const closeOverlay = () => {
    store.set({ overlay: { kind: "closed" } });
    host.onDrawerClose();
  };
  const view = (comment: PreviewComment) =>
    host.onView({
      id: comment.id,
      pagePath: comment.pagePath,
      anchor: parsePreviewCommentAnchor(comment),
    });

  return (
    <>
      {overlay.kind === "drawer" ? (
        <PreviewCommentsDrawer
          box={box}
          size={size}
          repoId={TOKEN_REPO}
          comments={comments}
          detached={state.detached}
          focus={overlay.focus}
          previewPath={pagePath()}
          selectShortcut={<Kbd hotkey={PREVIEW_SELECT_ELEMENT_DEFAULT_HOTKEY} />}
          onView={view}
          onOpenPage={host.onOpenPage}
          onSelectElement={host.onSelectElement}
          onClose={closeOverlay}
        />
      ) : null}
      {overlay.kind === "popover" ? (
        <PreviewCommentPopover
          box={box}
          frameElement={null}
          repoId={TOKEN_REPO}
          popover={overlay.popover}
          comments={comments}
          detached={state.detached}
          previewPath={pagePath()}
          onStep={(id) =>
            store.set({
              overlay: { kind: "popover", popover: { ...overlay.popover, id } },
            })
          }
          onExpand={() => {
            store.set({ overlay: { kind: "drawer", focus: null } });
            reportWidth(storedSize.width, storedSize.offset);
          }}
          onClose={() => store.set({ overlay: { kind: "closed" } })}
        />
      ) : null}
      <AnimatePresence>
        {state.card ? (
          <EmbedCommentCard
            key={state.card.key}
            embed={state.card}
            hasSession={hasSession}
            onDone={() => store.set({ card: null })}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}

type CardPhase =
  | { kind: "editing"; error: string | null }
  | { kind: "sending" };

function EmbedCommentCard({
  embed,
  hasSession,
  onDone,
}: {
  embed: EmbedCard;
  hasSession: boolean;
  onDone: () => void;
}) {
  const [phase, setPhase] = useState<CardPhase>({ kind: "editing", error: null });
  const [height, setHeight] = useState<number | null>(null);
  const upload = useUploadChatAttachments();
  const { card, rect } = embed;
  const position = placeAnnotationCard(
    rect,
    { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight },
    height,
  );

  const submit = async (
    feedback: string,
    files: PromptInputMessage["files"],
  ) => {
    setPhase({ kind: "sending" });
    const uploads =
      files.length === 0
        ? { ids: [], failed: [] }
        : await upload(files).catch(() => null);
    if (!uploads || uploads.failed.length > 0) {
      const names = uploads ? describeFailedAttachments(uploads.failed) : "the files";
      setPhase({ kind: "editing", error: `Couldn't upload ${names}. Try again.` });
      return;
    }
    const error = await card.onSubmit(feedback, uploads.ids);
    if (error === null) onDone();
    else setPhase({ kind: "editing", error });
  };

  return (
    <Activity mode={phase.kind === "sending" ? "hidden" : "visible"}>
      <AnnotationCommentCard
        cardRef={(node) => {
          if (!node) return;
          const observer = new ResizeObserver(() => setHeight(node.offsetHeight));
          observer.observe(node);
          return () => observer.disconnect();
        }}
        position={position}
        repoId={hasSession ? TOKEN_REPO : undefined}
        mode={card.mode}
        lastSendError={phase.kind === "editing" ? phase.error : null}
        isSubmitting={phase.kind === "sending"}
        onSubmit={(feedback, files) => void submit(feedback, files)}
        onCancel={() => {
          card.onCancel();
          onDone();
        }}
      />
    </Activity>
  );
}
