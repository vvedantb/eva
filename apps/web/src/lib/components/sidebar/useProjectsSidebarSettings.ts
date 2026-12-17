import { useLocalStorage } from "usehooks-ts";
import {
  DEFAULT_PROJECT_LIST_SETTINGS,
  parseProjectListSettings,
  type ProjectListSettings,
} from "@eva/shared/projectView";

/** The Projects sidebar's sort orders and "Show all projects" on this device. */
export function useProjectsSidebarSettings(): [
  ProjectListSettings,
  (patch: Partial<ProjectListSettings>) => void,
] {
  const [raw, setRaw] = useLocalStorage<ProjectListSettings>(
    "eva:projects-sidebar-sort:v1",
    DEFAULT_PROJECT_LIST_SETTINGS,
  );
  return [
    parseProjectListSettings(raw),
    (patch) =>
      setRaw((prev) => ({ ...parseProjectListSettings(prev), ...patch })),
  ];
}
