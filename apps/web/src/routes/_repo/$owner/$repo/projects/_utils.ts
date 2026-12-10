import { useLocalStorage } from "usehooks-ts";
import { useQueryStates } from "nuqs";
import type { ProjectSortDir, ProjectSortField } from "@eva/shared";
import type { ProjectStage } from "@eva/shared/projectStatus";
import {
  searchParser,
  sortDirParser,
  hiddenProjectStagesParser,
  projectSortFieldParser,
} from "@/lib/search-params";

type ProjectView = "kanban" | "timeline";
type SortField = ProjectSortField;
type SortDir = ProjectSortDir;
type TimelineRange = "quarterly" | "monthly" | "daily";

interface ProjectFilters {
  q: string;
  hiddenPhases: ProjectStage[];
  sortField: SortField;
  sortDir: SortDir;
    timelineRange: TimelineRange;
  timelineZoom: number;
}

interface ProjectLocalFilters {
  timelineRange: TimelineRange;
  timelineZoom: number;
}

const LOCAL_DEFAULTS: ProjectLocalFilters = {
  timelineRange: "daily",
  timelineZoom: 100,
};

const STORAGE_KEY = "project-filters-v2";

export type { ProjectView, SortField, ProjectFilters };

export function useProjectFilters(): [
  ProjectFilters,
  (patch: Partial<ProjectFilters>) => void,
] {
  const [localFilters, setLocalFilters] = useLocalStorage<ProjectLocalFilters>(
    STORAGE_KEY,
    LOCAL_DEFAULTS,
  );

  const [urlFilters, setUrlFilters] = useQueryStates({
    q: searchParser,
    hiddenPhases: hiddenProjectStagesParser,
    sortField: projectSortFieldParser,
    sortDir: sortDirParser,
  });

  const filters: ProjectFilters = {
    timelineRange: localFilters.timelineRange ?? LOCAL_DEFAULTS.timelineRange,
    timelineZoom: localFilters.timelineZoom ?? LOCAL_DEFAULTS.timelineZoom,
    ...urlFilters,
  };

  const setParams = (patch: Partial<ProjectFilters>) => {
    const { timelineRange, timelineZoom, ...urlPatch } = patch;
    const localPatch: Partial<ProjectLocalFilters> = {};
    if (timelineRange !== undefined) localPatch.timelineRange = timelineRange;
    if (timelineZoom !== undefined) localPatch.timelineZoom = timelineZoom;
    if (Object.keys(localPatch).length > 0) {
      setLocalFilters((prev) => ({
        timelineRange: prev.timelineRange,
        timelineZoom: prev.timelineZoom,
        ...localPatch,
      }));
    }
    if (Object.keys(urlPatch).length > 0) {
      void setUrlFilters(urlPatch);
    }
  };

  return [filters, setParams];
}
