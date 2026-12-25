import { z } from "zod";
import type { Id } from "../../../convex/_generated/dataModel";
import type { ProjectTask } from "./case";

const sessionId = z.custom<Id<"sessions">>((value) => typeof value === "string");

/** The rows Eva shows a coordinator, in the prompt's table and from `list_agents`. */
export const projectTaskRows = (tasks: readonly ProjectTask[]) =>
  tasks.map((task) => ({
    ...task,
    locked: false as const,
    sessionId: sessionId.parse(`task-${task.numId}`),
    path: `/vvedantb/eva/web/projects/9/${task.numId}`,
    workStatus: task.stage === "launched" ? ("done" as const) : ("in_progress" as const),
    withCoordinator: false,
    repo: "vvedantb/eva",
    waitingForCoordinator: false,
    newReports: [],
    coordinatorRetries: 0,
  }));
