import { readSignedInHint } from "./authHint";
import { convex } from "./convex";

export { convex };
export const hadSession = readSignedInHint();

// Start the singleton socket while the route tree evaluates and Clerk restores
// the session. The hint grants no access and starts no queries.
if (hadSession) {
  performance.mark("eva-convex-connecting");
  const unsubscribe = convex.subscribeToConnectionState((state) => {
    if (!state.isWebSocketConnected) return;
    performance.mark("eva-convex-connected");
    unsubscribe();
  });
}
