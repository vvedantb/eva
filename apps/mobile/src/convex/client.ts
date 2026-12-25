import { api } from "@eva/backend";
import { watchSocket } from "@eva/shared/socketWatch";
import { AppState } from "react-native";
import { CONVEX_URL } from "@/config";
import { StableConvexClient } from "./StableConvexClient";

const leaveToConvexBackoff = () => {};

const { webSocketConstructor, wake } = watchSocket(WebSocket, {
  ping: () => { convex.query(api.connection.ping).catch(() => {}); },
  reconnectNow: leaveToConvexBackoff,
});

export const convex = new StableConvexClient(CONVEX_URL, { unsavedChangesWarning: false, webSocketConstructor });

AppState.addEventListener("change", (state) => {
  if (state === "active") wake();
});
