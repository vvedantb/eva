import { useLocalStorage } from "usehooks-ts";
import {
  isProjectListGrouping,
  type ProjectListGrouping,
} from "@eva/shared/projectView";

/** How the Projects sidebar groups its rows on this device (App or Stage). */
export function useProjectsGrouping(): [
  ProjectListGrouping,
  (grouping: ProjectListGrouping) => void,
] {
  const [stored, setStored] = useLocalStorage<string>(
    "eva:projects-group-by",
    "app",
  );
  return [isProjectListGrouping(stored) ? stored : "app", setStored];
}
