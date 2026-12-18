import { useLocalStorage } from "usehooks-ts";
import {
  DEFAULT_PROJECT_LIST_GROUPING,
  isProjectListGrouping,
  type ProjectListGrouping,
} from "@eva/shared/projectView";

/**
 * How the Projects sidebar groups its rows on this device (None, App or
 * Stage). The key's `:v2` moved every device to the None default once.
 */
export function useProjectsGrouping(): [
  ProjectListGrouping,
  (grouping: ProjectListGrouping) => void,
] {
  const [stored, setStored] = useLocalStorage<string>(
    "eva:projects-group-by:v2",
    DEFAULT_PROJECT_LIST_GROUPING,
  );
  return [
    isProjectListGrouping(stored) ? stored : DEFAULT_PROJECT_LIST_GROUPING,
    setStored,
  ];
}
