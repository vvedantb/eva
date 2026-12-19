import type { EvaTool } from "./registry";

/** The chat kinds MCP tools name: a session (any piece of work) or a project's coordinator chat. */
export const MCP_ENTITY_KINDS = ["session", "project"] as const;
export type McpEntityKind = (typeof MCP_ENTITY_KINDS)[number];

export type McpCallerOwner =
  | { kind: "project"; projectId: string }
  | { kind: "session"; sessionId: string; projectId?: string };

export type ProjectCaller =
  | { role: "coordinator"; projectId: string }
  | { role: "child"; projectId: string; sessionId: string };

export function projectCallerOf(
  owner: McpCallerOwner | undefined,
): ProjectCaller | undefined {
  if (owner === undefined) return undefined;
  if (owner.kind === "project") {
    return { role: "coordinator", projectId: owner.projectId };
  }
  return owner.projectId === undefined
    ? undefined
    : { role: "child", projectId: owner.projectId, sessionId: owner.sessionId };
}

export type NewSessionProject =
  | { kind: "none" }
  | { kind: "project"; projectId: string; handToCoordinator: boolean }
  | { kind: "refused"; message: string };

export function resolveNewSessionProject(
  caller: ProjectCaller | undefined,
  args: { projectId?: string; standalone?: boolean },
): NewSessionProject {
  if (caller?.role === "coordinator") {
    if (args.standalone === true) {
      return {
        kind: "refused",
        message:
          "The project coordinator creates sessions only in its own project. Drop standalone.",
      };
    }
    if (args.projectId !== undefined && args.projectId !== caller.projectId) {
      return {
        kind: "refused",
        message: "The project coordinator creates sessions only in its own project.",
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
  "retry_session",
  "start_session",
  "merge_session_into",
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
  "create_sessions_batch",
  "stop_agent",
]);

const COORDINATOR_HIDDEN_TOOLS: ReadonlySet<string> = new Set([
  "create_and_start_session",
  "schedule_session",
  "start_dev_server",
  "restart_background_commands",
  "rerun_startup_commands",
]);

const SESSION_ONLY_TOOLS: ReadonlySet<string> = new Set(["update_plan"]);

export type ToolAccess = { kind: "allow" } | { kind: "hide" };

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
    return { kind: "hide" };
  }
  return { kind: "allow" };
}

export function applyProjectToolPolicy(
  tools: readonly EvaTool[],
  caller: ProjectCaller | undefined,
): EvaTool[] {
  return tools.filter(
    (tool) => projectToolAccess(caller, tool.name).kind === "allow",
  );
}

export interface ProjectTargetFacts {
  kind: McpEntityKind;
  targetId: string;
  projectId?: string;
}

export type TargetIntent = "read" | "write" | "rename" | "message";

export function projectTargetRefusal(
  caller: ProjectCaller | undefined,
  target: ProjectTargetFacts,
  intent: TargetIntent,
): string | null {
  if (caller === undefined || intent === "read") return null;
  if (caller.role === "child") {
    if (target.kind === "session" && target.targetId === caller.sessionId) {
      return null;
    }
    return target.projectId === caller.projectId
      ? "A project session cannot change its sibling sessions or its project. Tell the coordinator with report_to_coordinator."
      : null;
  }
  if (target.projectId === caller.projectId) return null;
  if (target.kind === "project" && (intent === "rename" || intent === "message")) {
    return null;
  }
  return "The project coordinator acts only on its own project and its sessions. In other projects it can only rename a project (rename_chat) and message a project's coordinator chat (send_chat_message).";
}

/**
 * Why a project coordinator may not get this chat's preview link, or null when
 * it may. Only the project preview is linked: a project session's preview is
 * refused, even when the person asks for it. Other callers get every link.
 */
export function coordinatorPreviewRefusal(
  caller: ProjectCaller | undefined,
  target: { kind: McpEntityKind; projectId?: string },
): string | null {
  if (caller?.role !== "coordinator") return null;
  if (target.kind !== "session" || target.projectId === undefined) return null;
  return "A project coordinator never sends a session's preview link. Link the project preview instead (call get_preview_url with no target). If the person asks for a session's preview, tell them in words: open the session's tab in the project, then its Preview tab.";
}
