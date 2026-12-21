import { ConvexError } from "convex/values";
import {
  DEFAULT_MAX_OPUS_TASKS,
  MAX_OPUS_TASK_CHOICES,
  maxOpusTasksLabel,
} from "@eva/shared/projectStatus";
import type { Doc } from "../_generated/dataModel";
import {
  findAIModelOption,
  normalizeAIModel,
  PROJECT_TASK_DEFAULT_MODEL,
  type AIModel,
} from "../validators";

type BudgetFields = Pick<Doc<"projects">, "taskModel" | "maxOpusTasks">;

export function projectTaskModel(project: BudgetFields | null): AIModel {
  return normalizeAIModel(project?.taskModel ?? PROJECT_TASK_DEFAULT_MODEL);
}

export function projectMaxOpusTasks(project: BudgetFields): number {
  return project.maxOpusTasks ?? DEFAULT_MAX_OPUS_TASKS;
}

export function assertMaxOpusTasks(value: number): void {
  if (!MAX_OPUS_TASK_CHOICES.some((choice) => choice === value)) {
    throw new ConvexError(
      `The Opus cap must be one of ${MAX_OPUS_TASK_CHOICES.join(", ")}.`,
    );
  }
}

export function modelBudgetLine(project: BudgetFields): string {
  return `Default task model: ${findAIModelOption(projectTaskModel(project)).label}. ${maxOpusTasksLabel(projectMaxOpusTasks(project))}. Other tasks start while an Opus task waits for a free Opus slot.`;
}
