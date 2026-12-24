import { toolJsonResult } from "@vvedantb/server";
import { z } from "zod";
import {
  MAX_ENABLED_ROUTINES,
  ROUTINE_EVENTS,
  ROUTINE_GATES,
  SESSION_ROUTINE_GATES,
} from "@eva/shared/projectRoutines";
import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { AgentRoutineOwner } from "../_projects/routines";
import type { McpCallerOwner } from "./projectScope";
import { defineTool, type EvaTool } from "./registry";
import {
  confirmedDeleteArg,
  guarded,
  mcpGetContext,
  type McpCredentials,
} from "./toolShared";

/** The chat whose routines a caller manages. A project's session has none: its coordinator does. */
export function routineOwnerOf(
  owner: McpCallerOwner | undefined,
): AgentRoutineOwner | undefined {
  if (owner === undefined) return undefined;
  if (owner.kind === "project") return owner;
  return owner.projectId === undefined
    ? { kind: "work", sessionId: owner.sessionId }
    : undefined;
}

const OWNER_COPY = {
  project: {
    noun: "project",
    create:
      "a prompt that wakes you again and again, on a cron schedule or on project PR events. Use it, not a session,",
    events:
      "Project PR events that run the routine: pr_merged, ci_failed, pr_feedback. Only PRs of this project's sessions count.",
  },
  work: {
    noun: "session",
    create:
      "a prompt that Eva posts in this chat again and again, on a cron schedule or on events of this session's PRs. It keeps running while the sandbox sleeps, so use it, not a cron or timer inside the sandbox,",
    events:
      "Events of this session's PRs that run the routine: pr_merged, ci_failed, pr_feedback. Eva already wakes this chat for failing checks and review comments on them, so use those two only when the person asks.",
  },
} satisfies Record<
  AgentRoutineOwner["kind"],
  { noun: string; create: string; events: string }
>;

const routineIdInput = z
  .string()
  .describe("The routine's id, from list_routines or create_routine.");

export function routineTools(
  credentials: McpCredentials,
  ctx: ActionCtx,
): EvaTool[] {
  const owner = routineOwnerOf(credentials.owner);
  if (owner === undefined) return [];
  const copy = OWNER_COPY[owner.kind];
  const who = async () => {
    const { userId } = await mcpGetContext(ctx, credentials.clerkUserId);
    return { owner, userId };
  };

  const triggerInput = {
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
      .describe(copy.events),
  };
  const gates = owner.kind === "project" ? ROUTINE_GATES : SESSION_ROUTINE_GATES;
  const gateInput = z
    .enum(gates)
    .describe(
      `A free check before the run; when it finds nothing, the run is skipped and spends no tokens. One of: ${gates.join(", ")}.`,
    );

  return [
    defineTool({
      name: "create_routine",
      description: `Create a ${copy.noun} routine: ${copy.create} when the person asks for something that repeats ("every weekday at 9…", "whenever a PR merges…"). Add a gate when the routine only matters if something is wrong. It starts on. At most ${MAX_ENABLED_ROUTINES} routines can be on per ${copy.noun}. Reply with "when" from the result, in plain words ("Weekdays 09:00").`,
      mutating: true,
      input: {
        title: z.string().min(1).describe('A short name, e.g. "Morning check".'),
        prompt: z
          .string()
          .min(1)
          .describe("What you do on each run. It must stand alone."),
        ...triggerInput,
        gate: gateInput.optional(),
      },
      handler: async (input) =>
        guarded(async () =>
          toolJsonResult(
            await ctx.runMutation(
              internal._projects.routines.createRoutineAsAgent,
              { ...(await who()), ...input },
            ),
          ),
        ),
    }),
    defineTool({
      name: "update_routine",
      description: `Change a ${copy.noun} routine's title, prompt, schedule, events or check. Pass only what changes. gate "none" removes the check.`,
      mutating: true,
      input: {
        routineId: routineIdInput,
        title: z.string().min(1).optional(),
        prompt: z.string().min(1).optional(),
        ...triggerInput,
        gate: z.union([gateInput, z.literal("none")]).optional(),
      },
      handler: async (input) =>
        guarded(async () =>
          toolJsonResult(
            await ctx.runMutation(
              internal._projects.routines.updateRoutineAsAgent,
              { ...(await who()), ...input },
            ),
          ),
        ),
    }),
    defineTool({
      name: "set_routine_enabled",
      description: `Turn a ${copy.noun} routine on or off. On computes a fresh next run from now.`,
      mutating: true,
      input: { routineId: routineIdInput, enabled: z.boolean() },
      handler: async (input) =>
        guarded(async () =>
          toolJsonResult(
            await ctx.runMutation(
              internal._projects.routines.setRoutineEnabledAsAgent,
              { ...(await who()), ...input },
            ),
          ),
        ),
    }),
    defineTool({
      name: "delete_routine",
      description: `Delete a ${copy.noun} routine.`,
      mutating: true,
      input: { routineId: routineIdInput, confirmed: confirmedDeleteArg },
      handler: async ({ routineId }) =>
        guarded(async () => {
          await ctx.runMutation(
            internal._projects.routines.deleteRoutineAsAgent,
            { ...(await who()), routineId },
          );
          return toolJsonResult({ routineId, status: "deleted" });
        }),
    }),
    defineTool({
      name: "list_routines",
      description: `List this ${copy.noun}'s routines with their prompt, schedule in plain words, check, on/off state, next and last run.`,
      mutating: false,
      input: {},
      handler: async () =>
        guarded(async () =>
          toolJsonResult(
            await ctx.runQuery(
              internal._projects.routines.listRoutinesForAgent,
              await who(),
            ),
          ),
        ),
    }),
  ];
}
