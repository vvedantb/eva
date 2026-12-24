import { useLocalStorage } from "usehooks-ts";
import {
  WORK_VIEW_PATHS,
  type WorkViewPath,
} from "@/lib/components/sidebar/workViewPaths";

/** The board or timeline last picked on this device, which the rail's Work item opens. */
export function useWorkView(): [WorkViewPath, (path: WorkViewPath) => void] {
  const [stored, setStored] = useLocalStorage<string>(
    "eva:work-view",
    WORK_VIEW_PATHS[0],
  );
  return [
    WORK_VIEW_PATHS.find((path) => path === stored) ?? WORK_VIEW_PATHS[0],
    setStored,
  ];
}
