import { useLocalStorage } from "usehooks-ts";
import {
  isSessionLayout,
  type SessionLayout,
} from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";

/** Row density of the Projects sidebar on this device: list or folder. */
export function useProjectsSidebarLayout(): [
  SessionLayout,
  (layout: SessionLayout) => void,
] {
  const [stored, setStored] = useLocalStorage<string>(
    "eva:projects-sidebar-layout",
    "list",
  );
  return [isSessionLayout(stored) ? stored : "list", setStored];
}
