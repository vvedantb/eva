import { useLocalStorage } from "usehooks-ts";
import {
  DEFAULT_PROJECT_LIST_SORT,
  parseProjectListSort,
  type ProjectListSort,
} from "@eva/shared/projectView";

/** How the Projects sidebar sorts its apps and projects on this device. */
export function useProjectsSidebarSort(): [
  ProjectListSort,
  (patch: Partial<ProjectListSort>) => void,
] {
  const [raw, setRaw] = useLocalStorage<ProjectListSort>(
    "eva:projects-sidebar-sort:v1",
    DEFAULT_PROJECT_LIST_SORT,
  );
  return [
    parseProjectListSort(raw),
    (patch) => setRaw((prev) => ({ ...parseProjectListSort(prev), ...patch })),
  ];
}
