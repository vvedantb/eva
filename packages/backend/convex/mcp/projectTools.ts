import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import { z } from "zod";
import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import {
  guarded,
  mcpGetContext,
  mcpTaskModelArg,
  type McpCredentials,
} from "./toolShared";
import { defineTool, type EvaTool } from "./registry";
import { ASK_KIND_RULE, REPORT_KIND_RULE } from "../_sessions/sessionPrompt";
import { projectCallerOf, type ProjectCaller } from "./projectScope";
import {
  MAX_ENABLED_ROUTINES,
  ROUTINE_EVENTS,
  ROUTINE_GATES,
} from "@eva/shared/projectRoutines";

/**
 * Names one task of the caller's project: its Convex id, or its number in the
 * project ("#3" → 3). Shared by the project-aware task tools.
 */
export const projectTaskRefArgs = {
  taskId: z
    .string()
    .optional()
    .describe("The task's Convex id. Or name it with taskNumber."),
  taskNumber: z
    .number()
    .int()
    .optional()
    .describe(
      'The task\'s number in this project (3 for "#3"). Project chats only.',
    ),
};

/**
 * Resolves `taskId` / `taskNumber` to a task id inside the caller's project.
 * A bare `taskId` passes through (the tool's own checks apply to it).
 */
export async function resolveProjectTaskRef(
  ctx: ActionCtx,
  caller: ProjectCaller | undefined,
  ref: { taskId?: string; taskNumber?: number },
): Promise<string | ReturnType<typeof toolErrorResult> | undefined> {
  if (ref.taskId !== undefined) return ref.taskId;
  if (ref.taskNumber === undefined) return undefined;
  if (caller === undefined) {
    return toolErrorResult(
      "taskNumber works only in a project chat. Pass taskId instead.",
    );
  }
  const taskId = await ctx.runQuery(
    internal.mcp.projectQueries.projectTaskByNumber,
    { projectId: caller.projectId, taskNumber: ref.taskNumber },
  );
  return (
    taskId ?? toolErrorResult(`This project has no task #${ref.taskNumber}.`)
  );
}

/**
 * A child task never changes a sibling's or its project's doc or artifact
 * (decision 14). Null when the caller may write the row.
 */
export async function siblingRowRefusal(
  ctx: ActionCtx,
  caller: ProjectCaller | undefined,
  table: "docs" | "artifacts",
  id: string,
): Promise<ReturnType<typeof toolErrorResult> | null> {
  if (caller?.role !== "child") return null;
  const scope = await ctx.runQuery(internal.mcp.projectQueries.rowSourceScope, {
    table,
    id,
  });
  const own = scope.taskId !== undefined && scope.taskId === caller.taskId;
  if (own || scope.projectId !== caller.projectId) return null;
  return toolErrorResult(
    "A project task cannot change a sibling's or the project's docs and artifacts. Tell the coordinator with report_to_coordinator.",
  );
}

const QUIET_REPLY_REFUSALS: Record<
  "not_coordinator_chat" | "no_turn" | "not_a_wake" | "person_message",
  string
> = {
  not_coordinator_chat: "quiet_reply works only in this project's coordinator chat.",
  no_turn: "No turn is running in this chat.",
  not_a_wake: "Only an automatic [project-update] turn can be quiet. Reply in full.",
  person_message: "A person's message reached this turn. Reply to it in full.",
};

/**
 * Tools that exist only inside a project (`projectToolAccess` hides each
 * from every other caller): the coordinator's summary, retry, and its start
 * and merge of tasks handed to it, and a child task's report up to its
 * coordinator.
 */
export function projectTools(
  credentials: McpCredentials,
  ctx: ActionCtx,
): EvaTool[] {
  const caller = projectCallerOf(credentials.owner);
  if (caller === undefined) return [];
  const { clerkUserId, chatId } = credentials;
  const tools: EvaTool[] = [];

  tools.push(
    defineTool({
      name: "update_project_summary",
      description: `Replace this project's summary document (the ledger people read) with new markdown. Coordinator only. Pass the whole text, not a diff. Use these sections: Goal, Launched, In progress, Next, Decisions, Risks. Do not write task counts: the project shows live counts above the summary.`,
      mutating: true,
      alwaysLoad: true,
      input: {
        markdown: z.string().describe("The full summary as markdown."),
      },
      handler: async ({ markdown }) =>
        guarded(async () => {
          if (caller.role !== "coordinator") {
            return toolErrorResult("Only the project coordinator keeps the summary.");
          }
          const { userId } = await mcpGetContext(ctx, clerkUserId);
          const docId = await ctx.runMutation(
            internal.mcp.projectQueries.updateProjectSummary,
            { projectId: caller.projectId, userId, markdown },
          );
          return toolJsonResult({ docId, status: "updated" });
        }),
    }),
  );

  tools.push(
    defineTool({
      name: "retry_task",
      description: `Restart one failed task of this project, once (coordinator only). Pass a note on what went wrong and what to change; the retried run reads it. The run continues on the task's own branch. A task can be retried by the coordinator only once: after a second failure a person decides.`,
      mutating: true,
      input: {
        ...projectTaskRefArgs,
        note: z
          .string()
          .min(1)
          .describe("What went wrong and what the retry should do differently."),
        model: mcpTaskModelArg,
      },
      handler: async ({ note, model, ...ref }) =>
        guarded(async () => {
          if (caller.role !== "coordinator") {
            return toolErrorResult("Only the project coordinator retries tasks.");
          }
          const taskId = await resolveProjectTaskRef(ctx, caller, ref);
          if (taskId === undefined) {
            return toolErrorResult("Name the task with taskId or taskNumber.");
          }
          if (typeof taskId !== "string") return taskId;
          await ctx.runMutation(
            internal.buildWorkflow.retryFailedTaskAsCoordinator,
            { projectId: caller.projectId, taskId, note, model },
          );
          return toolJsonResult({ taskId, status: "retry_started" });
        }),
    }),
  );

  tools.push(
    defineTool({
      name: "start_task",
      description: `Start one task that was handed to you, or a scheduled task now (coordinator only). It runs as its own task, with its own branch and PR. Use it for an item no open task covers; to add an item to an open task instead, use merge_task_into.`,
      mutating: true,
      input: { ...projectTaskRefArgs, model: mcpTaskModelArg },
      handler: async ({ model, ...ref }) =>
        guarded(async () => {
          if (caller.role !== "coordinator") {
            return toolErrorResult("Only the project coordinator starts handed tasks.");
          }
          const taskId = await resolveProjectTaskRef(ctx, caller, ref);
          if (taskId === undefined) {
            return toolErrorResult("Name the task with taskId or taskNumber.");
          }
          if (typeof taskId !== "string") return taskId;
          await ctx.runMutation(internal.buildWorkflow.startTaskAsCoordinator, {
            projectId: caller.projectId,
            taskId,
            model,
          });
          return toolJsonResult({ taskId, status: "started" });
        }),
    }),
  );

  tools.push(
    defineTool({
      name: "merge_task_into",
      description: `Close one task that was handed to you by adding it to an open task of this project (coordinator only). First give the open task the item with send_chat_message, then call this: the item is cancelled and shows "Added to #N". The target must be open: not done or cancelled. A task whose PR merged reopens when send_chat_message gives it a small, related item.`,
      mutating: true,
      input: {
        ...projectTaskRefArgs,
        intoTaskId: z
          .string()
          .optional()
          .describe("The open task's Convex id. Or name it with intoTaskNumber."),
        intoTaskNumber: z
          .number()
          .int()
          .optional()
          .describe('The open task\'s number in this project (4 for "#4").'),
      },
      handler: async ({ intoTaskId, intoTaskNumber, ...ref }) =>
        guarded(async () => {
          if (caller.role !== "coordinator") {
            return toolErrorResult("Only the project coordinator merges tasks.");
          }
          const taskId = await resolveProjectTaskRef(ctx, caller, ref);
          if (taskId === undefined) {
            return toolErrorResult("Name the item with taskId or taskNumber.");
          }
          if (typeof taskId !== "string") return taskId;
          const into = await resolveProjectTaskRef(ctx, caller, {
            taskId: intoTaskId,
            taskNumber: intoTaskNumber,
          });
          if (into === undefined) {
            return toolErrorResult(
              "Name the open task with intoTaskId or intoTaskNumber.",
            );
          }
          if (typeof into !== "string") return into;
          const { intoTaskNumber: number } = await ctx.runMutation(
            internal.buildWorkflow.mergeTaskIntoAsCoordinator,
            { projectId: caller.projectId, taskId, intoTaskId: into },
          );
          return toolJsonResult({
            taskId,
            intoTaskId: into,
            status: number !== undefined ? `added_to_#${number}` : "merged",
          });
        }),
    }),
  );

  tools.push(
    defineTool({
      name: "quiet_reply",
      description: `Mark this turn's reply as needing nothing from the person (coordinator only). Use it only on an automatic "[project-update]" turn (task turn ends, PR checks, review bots, routines) when there is no decision, question, merge-ready report, failure or asked-for news for the person. The reply then folds into the "Project update" line; the person can still open it. Call it, then reply in one line. It is refused on a turn a person's message started or reached.`,
      mutating: true,
      alwaysLoad: true,
      input: {},
      handler: async () =>
        guarded(async () => {
          if (caller.role !== "coordinator") {
            return toolErrorResult("Only the project coordinator replies quietly.");
          }
          if (chatId === undefined) {
            return toolErrorResult("This call has no coordinator chat.");
          }
          await mcpGetContext(ctx, clerkUserId);
          const status = await ctx.runMutation(
            internal._projects.quietReply.markQuietReply,
            { projectId: caller.projectId, chatId },
          );
          if (status === "quiet") return toolJsonResult({ status });
          return toolErrorResult(QUIET_REPLY_REFUSALS[status]);
        }),
    }),
  );

  tools.push(...routineTools(caller, ctx, clerkUserId));

  tools.push(
    defineTool({
      name: "report_to_coordinator",
      description: `Send a message up to this project's coordinator (project tasks only). Both kinds show on your task's row in the coordinator chat.
- ${REPORT_KIND_RULE}
- ${ASK_KIND_RULE} An ask wakes the coordinator at once; a report does not. Do not commit partial work after an ask. Only one ask can be open at a time.`,
      mutating: true,
      alwaysLoad: true,
      input: {
        kind: z.enum(["report", "ask"]).describe('"report" or "ask".'),
        text: z.string().min(1).describe("The report or the question."),
      },
      handler: async ({ kind, text }) =>
        guarded(async () => {
          if (caller.role !== "child") {
            return toolErrorResult("Only a project's task reports to its coordinator.");
          }
          await mcpGetContext(ctx, clerkUserId);
          const reportId = await ctx.runMutation(
            internal._projects.reports.fileReportFromTask,
            { taskId: caller.taskId, kind, text },
          );
          return toolJsonResult({
            reportId,
            kind,
            status: "sent",
            ...(kind === "ask"
              ? {
                  next: "End your turn now. Your task waits for the answer, which starts your next run.",
                }
              : {}),
          });
        }),
    }),
  );

  return tools;
}

const routineTriggerInput = {
  cron: z
    .string()
    .optional()
    .describe(
      'A 5-field cron in the person\'s local time, e.g. "0 9 * * 1-5" for weekdays at 09:00. Pass cron or events, not both.',
    ),
  timeZone: z
    .string()
    .optional()
    .describe(
      "IANA time zone the cron reads in. Defaults to the person's time zone.",
    ),
  events: z
    .array(z.enum(ROUTINE_EVENTS))
    .min(1)
    .optional()
    .describe(
      "Project PR events that run the routine: pr_merged, ci_failed, pr_feedback. Only PRs of this project's tasks count.",
    ),
};

const routineGateInput = z
  .enum(ROUTINE_GATES)
  .describe(
    "A free check before the run; when it finds nothing, the run is skipped and spends no tokens. task_failed_or_stuck, pr_ci_failing or pr_new_review_comments.",
  );

const routineIdInput = z
  .string()
  .describe("The routine's id, from list_routines or create_routine.");

function routineTools(
  caller: ProjectCaller,
  ctx: ActionCtx,
  clerkUserId: string,
): EvaTool[] {
  if (caller.role !== "coordinator") return [];
  const coordinator = async () => {
    const { userId } = await mcpGetContext(ctx, clerkUserId);
    return { projectId: caller.projectId, userId };
  };

  return [
    defineTool({
      name: "create_routine",
      description: `Create a project routine (coordinator only): a prompt that wakes you again and again, on a cron schedule or on project PR events. It starts on. At most ${MAX_ENABLED_ROUTINES} routines can be on per project. Reply with "when" from the result, in plain words.`,
      mutating: true,
      input: {
        title: z.string().min(1).describe('A short name, e.g. "Nudge stuck tasks".'),
        prompt: z
          .string()
          .min(1)
          .describe("What you do on each run. It must stand alone."),
        ...routineTriggerInput,
        gate: routineGateInput.optional(),
      },
      handler: async (input) =>
        guarded(async () => {
          const who = await coordinator();
          return toolJsonResult(
            await ctx.runMutation(
              internal._projects.routines.createRoutineAsCoordinator,
              { ...who, ...input },
            ),
          );
        }),
    }),
    defineTool({
      name: "update_routine",
      description: `Change a project routine's title, prompt, schedule, events or check (coordinator only). Pass only what changes. gate "none" removes the check.`,
      mutating: true,
      input: {
        routineId: routineIdInput,
        title: z.string().min(1).optional(),
        prompt: z.string().min(1).optional(),
        ...routineTriggerInput,
        gate: z.union([routineGateInput, z.literal("none")]).optional(),
      },
      handler: async (input) =>
        guarded(async () => {
          const who = await coordinator();
          return toolJsonResult(
            await ctx.runMutation(
              internal._projects.routines.updateRoutineAsCoordinator,
              { ...who, ...input },
            ),
          );
        }),
    }),
    defineTool({
      name: "set_routine_enabled",
      description: `Turn a project routine on or off (coordinator only). On computes a fresh next run from now.`,
      mutating: true,
      input: { routineId: routineIdInput, enabled: z.boolean() },
      handler: async (input) =>
        guarded(async () => {
          const who = await coordinator();
          return toolJsonResult(
            await ctx.runMutation(
              internal._projects.routines.setRoutineEnabledAsCoordinator,
              { ...who, ...input },
            ),
          );
        }),
    }),
    defineTool({
      name: "delete_routine",
      description: `Delete a project routine (coordinator only).`,
      mutating: true,
      input: { routineId: routineIdInput },
      handler: async (input) =>
        guarded(async () => {
          const who = await coordinator();
          await ctx.runMutation(
            internal._projects.routines.deleteRoutineAsCoordinator,
            { ...who, ...input },
          );
          return toolJsonResult({ routineId: input.routineId, status: "deleted" });
        }),
    }),
    defineTool({
      name: "list_routines",
      description: `List this project's routines with their prompt, schedule in plain words, check, on/off state, next and last run (coordinator only).`,
      mutating: false,
      input: {},
      handler: async () =>
        guarded(async () => {
          const who = await coordinator();
          return toolJsonResult(
            await ctx.runQuery(
              internal._projects.routines.listRoutinesForCoordinator,
              who,
            ),
          );
        }),
    }),
  ];
}
