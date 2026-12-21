import {
  PROJECT_STAGE_TONE,
  PROJECT_TASK_DISPLAY_STATUS_TONE,
  type ProjectStage,
  type ProjectTaskDisplayStatus,
  type ProjectTone,
} from "@eva/shared/projectStatus";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconAlertTriangle } from "@tabler/icons-react-native";
import { statusAppearance } from "@/quickTasks/statusAppearance";
import type { Scheme } from "@/ui/theme";

function toneAppearance(tone: ProjectTone, scheme: Scheme) {
  if (tone === "warning") {
    const warning = EVA_THEME[scheme].warning;
    return { icon: IconAlertTriangle, text: warning, bar: warning, bg: EVA_THEME[scheme].warningBg };
  }
  return statusAppearance(tone, scheme);
}

export function projectStageAppearance(stage: ProjectStage, scheme: Scheme) {
  return toneAppearance(PROJECT_STAGE_TONE[stage], scheme);
}

export function taskDisplayStatusAppearance(status: ProjectTaskDisplayStatus, scheme: Scheme) {
  return toneAppearance(PROJECT_TASK_DISPLAY_STATUS_TONE[status], scheme);
}
