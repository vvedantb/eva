import { observeStartup } from "./rum";
import { readSignedInHint } from "./authHint";
import { convex } from "./convex";

observeStartup();
export { convex };
export const hadSession = readSignedInHint();

if (hadSession) {
  performance.mark("eva-convex-connecting");
  const unsubscribe = convex.subscribeToConnectionState((state) => {
    if (!state.isWebSocketConnected) return;
    performance.mark("eva-convex-connected");
    unsubscribe();
  });
}
