import { useLocalStorage } from "usehooks-ts";
import {
  isSessionsRailView,
  SESSIONS_RAIL_VIEW_STORAGE_KEY,
  type SessionsRailView,
} from "@eva/shared/sessionsRailView";

/** The Sessions rail's last view on this device (List or Board). */
export function useSessionsRailView(): [
  SessionsRailView,
  (view: SessionsRailView) => void,
] {
  const [stored, setStored] = useLocalStorage<string>(
    SESSIONS_RAIL_VIEW_STORAGE_KEY,
    "list",
  );
  return [isSessionsRailView(stored) ? stored : "list", setStored];
}
