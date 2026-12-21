import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import { z } from "zod";
import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import {
  guarded,
  mcpGetContext,
  confirmedDeleteArg,
  mcpSessionModelArg,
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

export const projectSessionRefArgs = {
  sessionId: z
    .string()
    .optional()
    .describe("The session's Convex id. Or name it with sessionNumber."),
  sessionNumber: z
    .number()
    .int()
    .optional()
    .describe(
      'The session\'s number in this project (42 for "#42"). Project chats only.',
    ),
};

export async function resolveProjectSessionRef(
  ctx: ActionCtx,
  caller: ProjectCaller | undefined,
  ref: { sessionId?: string; sessionNumber?: number },
): Promise<string | ReturnType<typeof toolErrorResult> | undefined> {
  if (ref.sessionId !== undefined) return ref.sessionId;
  if (ref.sessionNumber === undefined) return undefined;
  if (caller === undefined) {
    return toolErrorResult(
      "sessionNumber works only in a project chat. Pass sessionId instead.",
    );
  }
  const found = await ctx.runQuery(
    internal.mcp.projectQueries.projectSessionByNumber,
    { projectId: caller.projectId, sessionNumber: ref.sessionNumber },
  );
  switch (found.kind) {
    case "found":
      return found.sessionId;
    case "ambiguous":
      return toolErrorResult(
        `Several sessions of this project are #${ref.sessionNumber} (in different repos). Pass sessionId instead.`,
      );
    case "missing":
      return toolErrorResult(
        `This project has no session #${ref.sessionNumber}.`,
      );
  }
}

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
  const own =
    scope.sessionId !== undefined && scope.sessionId === caller.sessionId;
  if (own || scope.projectId !== caller.projectId) return null;
  return toolErrorResult(
    "A project session cannot change a sibling's or the project's docs and artifacts. Tell the coordinator with report_to_coordinator.",
  );
}

export function projectTools(
  credentials: McpCredentials,
  ctx: ActionCtx,
): EvaTool[] {
  const caller = projectCallerOf(credentials.owner);
  if (caller === undefined) return [];
  const { clerkUserId } = credentials;
  const tools: EvaTool[] = [];

  tools.push(
    defineTool({
      name: "update_project_summary",
      description: `Replace this project's summary document (the ledger people read) with new markdown. Coordinator only. Pass the whole text, not a diff. Use these sections: Goal, Launched, In progress, Next, Decisions, Risks. Do not write session counts: the project shows live counts above the summary.`,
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
      name: "retry_session",
      description: `Restart one failed session of this project, once (coordinator only). Pass a note on what went wrong and what to change; the retried run reads it. The run continues on the session's own branch. A session can be retried by the coordinator only once: after a second failure a person decides.`,
      mutating: true,
      input: {
        ...projectSessionRefArgs,
        note: z
          .string()
          .min(1)
          .describe("What went wrong and what the retry should do differently."),
        model: mcpSessionModelArg,
      },
      handler: async ({ note, model, ...ref }) =>
        guarded(async () => {
          if (caller.role !== "coordinator") {
            return toolErrorResult("Only the project coordinator retries sessions.");
          }
          const sessionId = await resolveProjectSessionRef(ctx, caller, ref);
          if (sessionId === undefined) {
            return toolErrorResult("Name the session with sessionId or sessionNumber.");
          }
          if (typeof sessionId !== "string") return sessionId;
          await ctx.runMutation(
            internal.buildWorkflow.retryFailedTaskAsCoordinator,
            { projectId: caller.projectId, sessionId, note, model },
          );
          return toolJsonResult({ sessionId, status: "retry_started" });
        }),
    }),
  );

  tools.push(
    defineTool({
      name: "start_session",
      description: `Start one session that was handed to you, or a scheduled session now (coordinator only). It runs on its own, with its own branch and PR. Use it for an item no open session covers; to add an item to an open session instead, use merge_session_into.`,
      mutating: true,
      input: { ...projectSessionRefArgs, model: mcpSessionModelArg },
      handler: async ({ model, ...ref }) =>
        guarded(async () => {
          if (caller.role !== "coordinator") {
            return toolErrorResult("Only the project coordinator starts handed sessions.");
          }
          const sessionId = await resolveProjectSessionRef(ctx, caller, ref);
          if (sessionId === undefined) {
            return toolErrorResult("Name the session with sessionId or sessionNumber.");
          }
          if (typeof sessionId !== "string") return sessionId;
          await ctx.runMutation(internal.buildWorkflow.startTaskAsCoordinator, {
            projectId: caller.projectId,
            sessionId,
            model,
          });
          return toolJsonResult({ sessionId, status: "started" });
        }),
    }),
  );

  tools.push(
    defineTool({
      name: "merge_session_into",
      description: `Close one session that was handed to you by adding it to an open session of this project (coordinator only). First give the open session the item with send_chat_message, then call this: the item is cancelled and shows "Added to #N". The target must be open: not done or cancelled. A session whose PR merged reopens when send_chat_message gives it a small, related item.`,
      mutating: true,
      input: {
        ...projectSessionRefArgs,
        intoSessionId: z
          .string()
          .optional()
          .describe("The open session's Convex id. Or name it with intoSessionNumber."),
        intoSessionNumber: z
          .number()
          .int()
          .optional()
          .describe('The open session\'s number in this project (42 for "#42").'),
      },
      handler: async ({ intoSessionId, intoSessionNumber, ...ref }) =>
        guarded(async () => {
          if (caller.role !== "coordinator") {
            return toolErrorResult("Only the project coordinator merges sessions.");
          }
          const sessionId = await resolveProjectSessionRef(ctx, caller, ref);
          if (sessionId === undefined) {
            return toolErrorResult("Name the item with sessionId or sessionNumber.");
          }
          if (typeof sessionId !== "string") return sessionId;
          const into = await resolveProjectSessionRef(ctx, caller, {
            sessionId: intoSessionId,
            sessionNumber: intoSessionNumber,
          });
          if (into === undefined) {
            return toolErrorResult(
              "Name the open session with intoSessionId or intoSessionNumber.",
            );
          }
          if (typeof into !== "string") return into;
          await ctx.runMutation(
            internal.buildWorkflow.mergeTaskIntoAsCoordinator,
            { projectId: caller.projectId, sessionId, intoSessionId: into },
          );
          const number = await ctx.runQuery(
            internal.mcp.projectQueries.sessionNumber,
            { sessionId: into },
          );
          return toolJsonResult({
            sessionId,
            intoSessionId: into,
            status: number !== null ? `added_to_#${number}` : "merged",
          });
        }),
    }),
  );

  tools.push(...routineTools(caller, ctx, clerkUserId));

  tools.push(
    defineTool({
      name: "report_to_coordinator",
      description: `Send a message up to this project's coordinator (project sessions only). Both kinds show on your session's row in the coordinator chat.
- ${REPORT_KIND_RULE}
- ${ASK_KIND_RULE} An ask wakes the coordinator at once; a report does not. Only one ask can be open at a time.`,
      mutating: true,
      alwaysLoad: true,
      input: {
        kind: z.enum(["report", "ask"]).describe('"report" or "ask".'),
        text: z.string().min(1).describe("The report or the question."),
      },
      handler: async ({ kind, text }) =>
        guarded(async () => {
          if (caller.role !== "child") {
            return toolErrorResult("Only a project's session reports to its coordinator.");
          }
          await mcpGetContext(ctx, clerkUserId);
          const reportId = await ctx.runMutation(
            internal._projects.reports.fileReportFromTask,
            { sessionId: caller.sessionId, kind, text },
          );
          return toolJsonResult({
            reportId,
            kind,
            status: "sent",
            ...(kind === "ask"
              ? {
                  next: "End your turn now. Your session waits for the answer, which starts your next run.",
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
      "Project PR events that run the routine: pr_merged, ci_failed, pr_feedback. Only PRs of this project's sessions count.",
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
      description: `Create a project routine (coordinator only): a prompt that wakes you again and again, on a cron schedule or on project PR events. Use it, not a session, when the person asks for something that repeats ("every weekday at 9…", "whenever a PR merges…"). Add a gate when the routine only matters if something is wrong. It starts on. At most ${MAX_ENABLED_ROUTINES} routines can be on per project. Reply with "when" from the result, in plain words ("Weekdays 09:00").`,
      mutating: true,
      input: {
        title: z.string().min(1).describe('A short name, e.g. "Nudge stuck sessions".'),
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
      input: { routineId: routineIdInput, confirmed: confirmedDeleteArg },
      handler: async ({ routineId }) =>
        guarded(async () => {
          const who = await coordinator();
          await ctx.runMutation(
            internal._projects.routines.deleteRoutineAsCoordinator,
            { ...who, routineId },
          );
          return toolJsonResult({ routineId, status: "deleted" });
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
