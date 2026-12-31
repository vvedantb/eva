import { useSyncExternalStore } from "react";
import { RemoteCursors } from "@/lib/components/RemoteCursors";
import { useLiveCursors } from "@/lib/hooks/useLiveCursors";
import { TOKEN_USER_ID } from "./tokenConvexClient";

const PATH_CHECK_MS = 500;

function subscribePath(onChange: () => void) {
  const timer = window.setInterval(onChange, PATH_CHECK_MS);
  return () => window.clearInterval(timer);
}

/** The cursors of the other people on this page of the preview. */
export function EmbedCursors() {
  const path = useSyncExternalStore(subscribePath, () => window.location.pathname);
  return <RemoteCursors cursors={useLiveCursors(path, TOKEN_USER_ID)} />;
}
