import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import { z } from "zod";
import type { ActionCtx } from "../_generated/server";
import type { JsonValue } from "../_jev/jsonValue";
import {
  entityAccess,
  entityRefArgs,
  entitySummary,
  type EntityRef,
  type EntityTarget,
} from "./entityRef";
import {
  guarded,
  mcpCallAsUser,
  mcpGetContext,
  type McpCredentials,
} from "./toolShared";
import { defineTool, type EvaTool } from "./registry";
import { projectCallerOf } from "./projectScope";
import { projectSessionRefArgs, resolveProjectSessionRef } from "./projectTools";
import { internal } from "../_generated/api";

const scheduledAtArg = z
  .string()
  .datetime({ offset: true })
  .describe(
    'When to run, as an ISO 8601 time with a zone, e.g. "2026-10-01T09:00:00Z". Must be in the future.',
  );

const nullReply = z.null();

export function workTools(
  credentials: McpCredentials,
  ctx: ActionCtx,
): EvaTool[] {
  const tools: EvaTool[] = [];
  const { clerkUserId } = credentials;
  const { resolveEntityTarget } = entityAccess(ctx, credentials);

  function runMutation(path: string, args: Record<string, JsonValue>) {
    return mcpCallAsUser(
      ctx,
      clerkUserId,
      { type: "mutation", path, args },
      nullReply,
    );
  }

  function futureTime(
    iso: string,
  ): number | ReturnType<typeof toolErrorResult> {
    const at = Date.parse(iso);
    if (at <= Date.now()) {
      return toolErrorResult(
        `"${iso}" is not in the future. Pick a later time.`,
      );
    }
    return at;
  }

  const sessionInput = { ...entityRefArgs, ...projectSessionRefArgs };
  const caller = projectCallerOf(credentials.owner);

  async function resolveSession(
    ref: EntityRef & { sessionId?: string; sessionNumber?: number },
    includeDeleted = false,
  ): Promise<{ target: EntityTarget } | ReturnType<typeof toolErrorResult>> {
    const { sessionId, sessionNumber, ...rest } = ref;
    if (rest.kind !== undefined && rest.kind !== "session") {
      return toolErrorResult(`This tool acts on a session, not a ${rest.kind}.`);
    }
    const directId = await resolveProjectSessionRef(ctx, caller, {
      sessionId,
      sessionNumber,
    });
    if (typeof directId === "object") return directId;
    const { userId } = await mcpGetContext(ctx, clerkUserId);
    const resolved = await resolveEntityTarget(
      directId !== undefined
        ? { ...rest, id: directId, kind: "session" }
        : { ...rest, kind: "session" },
      userId,
      "write",
      includeDeleted,
    );
    if ("content" in resolved) return resolved;
    if (resolved.target.kind !== "session") {
      return toolErrorResult(
        `That reference is a ${resolved.target.kind}, not a session.`,
      );
    }
    return resolved;
  }

  tools.push(
    defineTool({
      name: "update_session",
      description: `Edit a session's title, description, tags, priority or base branch (and a project session's phaseLabel). Only the fields you pass change.

Status and review state cannot be changed here; those stay a person's call. "tags" replaces the whole tag list. "priority": null clears it.

In a project coordinator chat, name the session by sessionNumber; you can change only sessions of this project that have not started.`,
      mutating: true,
      input: {
        ...sessionInput,
        phaseLabel: z
          .string()
          .optional()
          .describe("Project coordinator only: the session's phase label. Empty clears it."),
        title: z.string().min(1).optional().describe("New title."),
        description: z
          .string()
          .optional()
          .describe("New description (the session's prompt), as markdown."),
        tags: z.array(z.string()).optional().describe("Replacement tag list."),
        priority: z
          .enum(["urgent", "high", "medium", "low"])
          .nullable()
          .optional()
          .describe("New priority, or null to clear it."),
        baseBranch: z
          .string()
          .optional()
          .describe("Branch the session's work is based on."),
      },
      handler: async ({
        title,
        description,
        tags,
        priority,
        baseBranch,
        phaseLabel,
        ...ref
      }) => {
        const updates: Record<string, JsonValue> = {};
        if (title !== undefined) updates.title = title;
        if (description !== undefined) updates.description = description;
        if (tags !== undefined) updates.tags = tags;
        if (priority !== undefined) updates.priority = priority;
        if (baseBranch !== undefined) updates.baseBranch = baseBranch;
        if (Object.keys(updates).length === 0 && phaseLabel === undefined) {
          return toolErrorResult(
            'Nothing to change: pass at least one of "title", "description", "tags", "priority", "baseBranch" or "phaseLabel".',
          );
        }
        if (phaseLabel !== undefined && caller?.role !== "coordinator") {
          return toolErrorResult(
            "Only a project coordinator sets a session's phaseLabel.",
          );
        }
        const resolved = await resolveSession(ref);
        if ("content" in resolved) return resolved;
        const { target } = resolved;
        if (caller?.role === "coordinator") {
          const refused = await guarded(async () => {
            await ctx.runMutation(
              internal.mcp.projectQueries.editSessionAsCoordinator,
              {
                projectId: caller.projectId,
                sessionId: target.targetId,
                ...(phaseLabel !== undefined ? { phaseLabel } : {}),
              },
            );
            return null;
          });
          if (refused !== null) return refused;
        }
        if (Object.keys(updates).length > 0) {
          await runMutation("sessions:updateWork", {
            id: target.targetId,
            ...updates,
          });
        }
        return toolJsonResult({
          ...entitySummary(target),
          updated: [
            ...Object.keys(updates),
            ...(phaseLabel !== undefined ? ["phaseLabel"] : []),
          ],
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "schedule_session",
      description: `Schedule a session to start running at a future time. Use update_scheduled_session to move an existing schedule.

Only sessions in "todo" can be scheduled, and not while a run is queued or running. The time must be in the future.`,
      mutating: true,
      input: { ...sessionInput, scheduledAt: scheduledAtArg },
      handler: async ({ scheduledAt, ...ref }) => {
        const at = futureTime(scheduledAt);
        if (typeof at !== "number") return at;
        const resolved = await resolveSession(ref);
        if ("content" in resolved) return resolved;
        const { target } = resolved;
        await runMutation("sessions:scheduleExecution", {
          id: target.targetId,
          scheduledAt: at,
        });
        return toolJsonResult({
          ...entitySummary(target),
          run: "scheduled",
          scheduledAt: new Date(at).toISOString(),
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "update_scheduled_session",
      description: `Move a session's scheduled run to a new future time. Any existing schedule is replaced; with none, a session outside a project gets one. Rejected when the time is not in the future.

In a project coordinator chat, name the session by sessionNumber; only this project's scheduled sessions (created with startAt) can be moved.`,
      mutating: true,
      input: { ...sessionInput, scheduledAt: scheduledAtArg },
      handler: async ({ scheduledAt, ...ref }) => {
        const at = futureTime(scheduledAt);
        if (typeof at !== "number") return at;
        const resolved = await resolveSession(ref);
        if ("content" in resolved) return resolved;
        const { target } = resolved;
        await runMutation("sessions:updateScheduledExecution", {
          id: target.targetId,
          scheduledAt: at,
        });
        return toolJsonResult({
          ...entitySummary(target),
          run: "rescheduled",
          scheduledAt: new Date(at).toISOString(),
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "cancel_scheduled_session",
      description: `Cancel a session's scheduled run before it starts. A session outside a project stays in todo; a project session that has not started is deleted. To run it now instead, use start_session. Does not stop a run already in progress (use stop_agent). Rejected when the session is not scheduled.

In a project coordinator chat, name the session by sessionNumber; only this project's sessions.`,
      mutating: true,
      input: sessionInput,
      handler: async (ref) => {
        const resolved = await resolveSession(ref);
        if ("content" in resolved) return resolved;
        const { target } = resolved;
        await runMutation("sessions:cancelScheduledExecution", {
          id: target.targetId,
        });
        return toolJsonResult({
          ...entitySummary(target),
          run: "schedule_cancelled",
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "delete_session",
      description: `Delete a session: it leaves the lists, its sandbox stops and its scheduled run is cancelled. Its page still opens, and restore_session brings it back. In a project coordinator chat, name the session by sessionNumber; only this project's idle sessions: nothing running or queued, and no draft or open PR. The error names the reason.`,
      mutating: true,
      input: sessionInput,
      handler: async (ref) => {
        const resolved = await resolveSession(ref);
        if ("content" in resolved) return resolved;
        const { target } = resolved;
        if (caller?.role === "coordinator") {
          const refused = await guarded(async () => {
            await ctx.runQuery(
              internal.mcp.projectQueries.assertCoordinatorMayDeleteSession,
              { projectId: caller.projectId, sessionId: target.targetId },
            );
            return null;
          });
          if (refused !== null) return refused;
        }
        await runMutation("sessions:deleteWork", { id: target.targetId });
        return toolJsonResult({ ...entitySummary(target), deleted: true });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "restore_session",
      description: `Undo delete_session: put a deleted session back in its lists. Its cancelled scheduled run does not come back. A session that is not deleted is left as it is.`,
      mutating: true,
      input: sessionInput,
      handler: async (ref) => {
        const resolved = await resolveSession(ref, true);
        if ("content" in resolved) return resolved;
        const { target } = resolved;
        await runMutation("sessions:restoreWork", { id: target.targetId });
        return toolJsonResult({ ...entitySummary(target), deleted: false });
      },
    }),
  );

  return tools;
}
