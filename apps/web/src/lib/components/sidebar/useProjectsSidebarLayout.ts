import { useLocalStorage } from "usehooks-ts";
import {
  isSessionLayout,
  type SessionLayout,
} from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";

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
