import { toolErrorResult } from "@vvedantb/server";
import { registerFlatTool, type EvaTool } from "./registry";

/** The task or project a sandbox chat speaks for (`chatOwner`). */
export type McpCallerOwner =
  | { kind: "project"; projectId: string }
  | { kind: "task"; taskId: string; projectId?: string };

export type ProjectCaller =
  | { role: "coordinator"; projectId: string }
  | { role: "child"; projectId: string; taskId: string };

export function projectCallerOf(
  owner: McpCallerOwner | undefined,
): ProjectCaller | undefined {
  if (owner === undefined) return undefined;
  if (owner.kind === "project") {
    return { role: "coordinator", projectId: owner.projectId };
  }
  return owner.projectId === undefined
    ? undefined
    : { role: "child", projectId: owner.projectId, taskId: owner.taskId };
}

export type NewTaskProject =
  | { kind: "none" }
  | { kind: "project"; projectId: string; handToCoordinator: boolean }
  | { kind: "refused"; message: string };

/**
 * The project a task made by `create_task` / `create_and_run_task` joins. A
 * coordinator's tasks join its project. A project task's follow-ups join its
 * project too, unless `standalone` is set or another `projectId` is named; the
 * coordinator triages them (`handToCoordinator`). Any other chat has no
 * default.
 */
export function resolveNewTaskProject(
  caller: ProjectCaller | undefined,
  args: { projectId?: string; standalone?: boolean },
): NewTaskProject {
  if (caller?.role === "coordinator") {
    if (args.standalone === true) {
      return {
        kind: "refused",
        message:
          "The project coordinator creates tasks only in its own project. Drop standalone.",
      };
    }
    if (args.projectId !== undefined && args.projectId !== caller.projectId) {
      return {
        kind: "refused",
        message: "The project coordinator creates tasks only in its own project.",
      };
    }
    return { kind: "project", projectId: caller.projectId, handToCoordinator: false };
  }
  if (args.standalone === true) {
    return args.projectId === undefined
      ? { kind: "none" }
      : {
          kind: "refused",
          message: "Pass either projectId or standalone, not both.",
        };
  }
  if (args.projectId !== undefined) {
    return {
      kind: "project",
      projectId: args.projectId,
      handToCoordinator: caller?.role === "child" && args.projectId === caller.projectId,
    };
  }
  return caller?.role === "child"
    ? { kind: "project", projectId: caller.projectId, handToCoordinator: true }
    : { kind: "none" };
}

const COORDINATOR_ONLY_TOOLS: ReadonlySet<string> = new Set([
  "update_project_summary",
  "quiet_reply",
  "retry_task",
  "start_task",
  "merge_task_into",
  "create_routine",
  "update_routine",
  "set_routine_enabled",
  "delete_routine",
  "list_routines",
  "start_project_preview",
  "use_project_branch",
  "run_project_preview_command",
  "get_project_preview_logs",
  "restart_project_preview",
]);

const CHILD_ONLY_TOOLS: ReadonlySet<string> = new Set(["report_to_coordinator"]);

const PROJECT_HIDDEN_TOOLS: ReadonlySet<string> = new Set(["propose_session"]);

const CHILD_HIDDEN_TOOLS: ReadonlySet<string> = new Set([
  "create_tasks_batch",
  "stop_agent",
]);

const COORDINATOR_HIDDEN_TOOLS: ReadonlySet<string> = new Set([
  "create_and_run_task",
  "schedule_task",
]);

const SESSION_ONLY_TOOLS: ReadonlySet<string> = new Set(["update_plan"]);

export type ToolAccess =
  | { kind: "allow" }
  | { kind: "hide" }
  | { kind: "refuse"; message: string };

/** What one caller may do with one tool, by name. */
export function projectToolAccess(
  caller: ProjectCaller | undefined,
  toolName: string,
): ToolAccess {
  const role = caller?.role;
  if (COORDINATOR_ONLY_TOOLS.has(toolName) && role !== "coordinator") {
    return { kind: "hide" };
  }
  if (CHILD_ONLY_TOOLS.has(toolName) && role !== "child") {
    return { kind: "hide" };
  }
  if (role !== undefined && PROJECT_HIDDEN_TOOLS.has(toolName)) {
    return { kind: "hide" };
  }
  if (role === "child" && CHILD_HIDDEN_TOOLS.has(toolName)) {
    return { kind: "hide" };
  }
  if (role === "coordinator" && COORDINATOR_HIDDEN_TOOLS.has(toolName)) {
    return { kind: "hide" };
  }
  if (role !== undefined && SESSION_ONLY_TOOLS.has(toolName)) {
    return {
      kind: "refuse",
      message:
        "This is a project chat. Plans live in the project summary (update_project_summary) and in tasks, not in a session Plan tab.",
    };
  }
  return { kind: "allow" };
}

function refusingTool(tool: EvaTool, message: string): EvaTool {
  const refuse = async () => toolErrorResult(message);
  return {
    ...tool,
    registerFlat: (server) => {
      registerFlatTool(
        server,
        tool.name,
        tool.description,
        tool.inputShape,
        tool.alwaysLoad,
        refuse,
      );
    },
    invoke: refuse,
  };
}

/** Applies `projectToolAccess` to a whole tool list. */
export function applyProjectToolPolicy(
  tools: readonly EvaTool[],
  caller: ProjectCaller | undefined,
): EvaTool[] {
  return tools.flatMap((tool) => {
    const access = projectToolAccess(caller, tool.name);
    if (access.kind === "hide") return [];
    if (access.kind === "refuse") return [refusingTool(tool, access.message)];
    return [tool];
  });
}

/** What a target check reads of a resolved chat. */
export interface ProjectTargetFacts {
  kind: "session" | "task" | "project";
  targetId: string;
  projectId?: string;
}

export type TargetIntent = "read" | "write" | "rename" | "message";

/**
 * Why `caller` may not change `target`, or null when it may. Reads are
 * always allowed (a child task reads its siblings, decision 14). A child
 * task changes only itself and work outside its project: never a sibling or
 * its project. A coordinator changes its own project and its tasks. In other
 * projects it may only rename a project ("rename") and message a project's
 * coordinator chat ("message"); every other write there is refused.
 */
export function projectTargetRefusal(
  caller: ProjectCaller | undefined,
  target: ProjectTargetFacts,
  intent: TargetIntent,
): string | null {
  if (caller === undefined || intent === "read") return null;
  if (caller.role === "child") {
    if (target.kind === "task" && target.targetId === caller.taskId) {
      return null;
    }
    return target.projectId === caller.projectId
      ? "A project task cannot change its sibling tasks or its project. Tell the coordinator with report_to_coordinator."
      : null;
  }
  if (target.projectId === caller.projectId) return null;
  if (target.kind === "project" && (intent === "rename" || intent === "message")) {
    return null;
  }
  return "The project coordinator acts only on its own project and its tasks. In other projects it can only rename a project (rename_chat) and message a project's coordinator chat (send_chat_message).";
}
