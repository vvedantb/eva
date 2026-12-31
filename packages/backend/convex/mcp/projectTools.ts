import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import { z } from "zod";
import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import {
  guarded,
  mcpGetContext,
  mcpStartSessionModelArg,
  type McpCredentials,
} from "./toolShared";
import { defineTool, type EvaTool } from "./registry";
import { ASK_KIND_RULE, REPORT_KIND_RULE } from "../_sessions/sessionPrompt";
import { PROJECT_SUMMARY_FORMAT } from "../_sessions/coordinatorRules";
import { projectCallerOf, type ProjectCaller } from "./projectScope";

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
      description: `Update what people read on this project's Details tab. Coordinator only. Pass everything each time, not a diff. headline, now and upNext fill the ledger, a timeline that also lists the tasks, logged decisions and the estimate. markdown replaces the summary document below it. Do not write session counts: the project shows live counts.
The summary document:
${PROJECT_SUMMARY_FORMAT}`,
      mutating: true,
      alwaysLoad: true,
      input: {
        headline: z
          .string()
          .min(1)
          .max(120)
          .describe(
            'One plain sentence on where the project stands, e.g. "Both pilots are under way; nothing is ready to try yet."',
          ),
        now: z
          .string()
          .min(1)
          .max(1200)
          .describe(
            "At most 3 short markdown paragraphs: what is happening, what the person will see next, and anything they can still change.",
          ),
        upNext: z
          .array(z.string().min(1).max(160))
          .max(6)
          .describe("The next pieces of work after the open tasks, in order. Empty when nothing is left."),
        markdown: z
          .string()
          .describe("The full summary document as markdown."),
      },
      handler: async ({ headline, now, upNext, markdown }) =>
        guarded(async () => {
          if (caller.role !== "coordinator") {
            return toolErrorResult("Only the project coordinator keeps the summary.");
          }
          const { userId } = await mcpGetContext(ctx, clerkUserId);
          const docId = await ctx.runMutation(
            internal.mcp.projectQueries.updateProjectSummary,
            { projectId: caller.projectId, userId, headline, now, upNext, markdown },
          );
          return toolJsonResult({ docId, status: "updated" });
        }),
    }),
  );

  tools.push(
    defineTool({
      name: "update_project_estimate",
      description: `Forecast when this whole project will be finished. Coordinator only. People see it as the bar on the project's Details page, and each change shows in the timeline with your reason. Count elapsed time from now, including review and merge waits, not agent working time. Give an honest range: wide when the work is unclear. Call it once the work is planned, and again only when the finish moves.`,
      mutating: true,
      input: {
        minHoursLeft: z.number().min(0).describe("Hours from now to the earliest likely finish."),
        maxHoursLeft: z.number().positive().describe("Hours from now to the latest likely finish."),
        reason: z
          .string()
          .min(1)
          .max(200)
          .describe(
            'One short sentence: what the range rests on, or what moved it, e.g. "Two more areas need a migration."',
          ),
      },
      handler: async ({ minHoursLeft, maxHoursLeft, reason }) =>
        guarded(async () => {
          if (caller.role !== "coordinator") {
            return toolErrorResult("Only the project coordinator estimates the project.");
          }
          const { userId } = await mcpGetContext(ctx, clerkUserId);
          const window = await ctx.runMutation(
            internal.mcp.projectQueries.updateProjectEstimate,
            { projectId: caller.projectId, userId, minHoursLeft, maxHoursLeft, reason },
          );
          return toolJsonResult({
            earliestFinish: new Date(window.earliestAt).toISOString(),
            latestFinish: new Date(window.latestAt).toISOString(),
            status: "updated",
          });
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
        model: mcpStartSessionModelArg,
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
      input: { ...projectSessionRefArgs, model: mcpStartSessionModelArg },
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
