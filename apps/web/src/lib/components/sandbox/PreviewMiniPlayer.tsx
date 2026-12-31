import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { isInternalAppHref } from "@eva/shared/safeUrl";
import { AnimatePresence } from "motion/react";
import { useMediaQuery } from "@vvedantb/ui";
import { MiniPlayerWindow } from "./_components/MiniPlayerWindow";
import { dropPreviewGroup, PreviewAnchor } from "./previewIframeHost";
import { DEFAULT_MINI_PLAYER_LOGICAL_SIZE } from "./previewContain";
import {
  closePreviewMiniPlayer,
  usePreviewMiniPlayer,
  type PreviewMiniPlayerEntry,
} from "./previewMiniPlayerStore";
import { PREVIEW_SLOT } from "./usePreviewMiniPlayerFrame";

export function PreviewMiniPlayer() {
  const entry = usePreviewMiniPlayer();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  return (
    <AnimatePresence>
      {entry !== null && isDesktop ? (
        <PreviewMiniPlayerWindow key={entry.entryKey} entry={entry} />
      ) : null}
    </AnimatePresence>
  );
}

function PreviewMiniPlayerWindow({ entry }: { entry: PreviewMiniPlayerEntry }) {
  const navigate = useNavigate();
  const logicalSize = entry.logicalSize ?? DEFAULT_MINI_PLAYER_LOGICAL_SIZE;
  const stale = useOwnerSandboxStale(entry);

  const expand = () => {
    if (!isInternalAppHref(entry.returnTo)) return;
    closePreviewMiniPlayer();
    void navigate({ to: entry.returnTo });
  };

  return (
    <MiniPlayerWindow
      entryKey={entry.entryKey}
      slot={PREVIEW_SLOT}
      label={`Preview: ${entry.title}`}
      title={entry.title}
      expandLabel="Back to session"
      onExpand={expand}
      onClose={closePreviewMiniPlayer}
    >
      <div className="relative min-h-0 flex-1 bg-black">
        <PreviewAnchor
          entryKey={entry.entryKey}
          group={entry.group}
          src={entry.src}
          epoch={entry.epoch}
          logicalSize={logicalSize}
          role="miniPlayer"
        />
      </div>
      {stale ? <StalePreviewSweeper sandboxId={entry.sandboxId} /> : null}
    </MiniPlayerWindow>
  );
}

function useOwnerSandboxStale(entry: PreviewMiniPlayerEntry): boolean {
  const { owner } = entry;
  const fixture =
    entry.src.startsWith("blob:") || entry.src.startsWith("data:");
  const session = useQuery(
    api.sessions.get,
    !fixture ? { id: owner.sessionId } : "skip",
  );
  const live = session && {
    sandboxId: session.sandboxId,
    active: session.status === "active",
  };
  return (
    live === null ||
    (live !== undefined && (live.sandboxId !== entry.sandboxId || !live.active))
  );
}

function StalePreviewSweeper({ sandboxId }: { sandboxId: string }) {
  return (
    <span
      hidden
      ref={() => {
        dropPreviewGroup(sandboxId);
      }}
    />
  );
}
