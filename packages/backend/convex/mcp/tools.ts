import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import { z } from "zod";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { fleetTools, orchestratorTools } from "./orchestratorTools";
import { entityTools } from "./entityTools";
import { chatSelfTools } from "./chatSelfTools";
import {
  attachmentTools,
  forwardAttachmentsArg,
  withForwardedAttachments,
  type ForwardAttachments,
} from "./attachmentTools";
import { chatContentTools } from "./chatContentTools";
import { workTools } from "./workTools";
import { automationTools } from "./automationTools";
import { tabQueueTools } from "./tabQueueTools";
import {
  agentInteractionTools,
  orchestratorQuestionTools,
} from "./agentInteractionTools";
import { defineTool, type EvaTool } from "./registry";
import {
  applyProjectToolPolicy,
  MCP_ENTITY_KINDS,
  projectCallerOf,
  resolveNewSessionProject,
  type NewSessionProject,
} from "./projectScope";
import { projectTools, siblingRowRefusal } from "./projectTools";
import { projectPreviewTools } from "./projectPreviewTools";
import { routineTools } from "./routineTools";
import { jsonValue } from "../_jev/jsonValue";
import { evaluateTool } from "../_mcp/evaluateTool";
import { previewTools } from "../_mcp/previewTools";
import { renderUiTool } from "../_mcp/renderUiTool";
import { renderHtmlTool } from "../_mcp/renderHtmlTool";
import { sendEmailTool } from "../_mcp/sendEmailTool";
import { reportBrokenEnvironmentTool } from "../_mcp/reportBrokenEnvironmentTool";
import {
  submitFeedbackTool,
  type SubmitFeedbackOutcome,
} from "../_mcp/submitFeedbackTool";
import { reactToMessageTool } from "../_mcp/reactToMessageTool";
import { EXTERNAL_FEEDBACK_DAILY_LIMIT } from "../feedback";
import type { AIModel } from "../validators";
import {
  entityAccess,
  entityRefArgs,
  entitySummary,
  repoRefArgs,
  type RepoRef,
} from "./entityRef";

import {
  APP_PARAM_DESCRIPTION,
  chatSourceArg,
  guarded,
  matchRepoByName,
  POSTGRES_REPLICA_ENV_KEY,
  mcpCallAsUser,
  repoRefLabel,
  mcpGetContext,
  mcpListUserRepos,
  mcpAccountArg,
  mcpCallerSender,
  mcpModelArg,
  mcpNewSessionModelArg,
  type McpCredentials,
  type RepoInfo,
} from "./toolShared";

const MODEL_COORDINATOR_ONLY =
  "model works only in a project coordinator chat. Drop it to use the default.";

const MODEL_REQUIRED =
  'Pass "model" for every session: choose the one that fits how hard the work is.';

const START_AT_COORDINATOR_ONLY =
  "startAt works only in a project coordinator chat. To start a session later, create it, then call schedule_session.";

export const ASK_TEAMMATE_TOOL_NAMES: ReadonlySet<string> = new Set([
  "list_work_profiles",
  "ask_teammate",
]);

interface RepoCredentials {
  convexUrl: string;
  deployKey: string;
}

/** The only tools Manager Ave's sandbox agent sees. */
export const AVE_TOOL_NAMES: ReadonlySet<string> = new Set([
  "list_repos",
  "list_agents",
  "list_entities",
  "get_agent_state",
  "send_agent_message",
  "launch_session",
  "create_session",
  "create_and_start_session",
  "create_sessions_batch",
  "create_project",
  "stop_agent",
  "cancel_queued_message",
  "list_pending_questions",
  "answer_pending_question",
  "watch_agent",
  "unwatch_agent",
  "get_preview_url",
]);

export function buildTools(
  credentials: McpCredentials,
  ctx: ActionCtx,
): EvaTool[] {
  const { clerkUserId, scopedRepoId, entityId, entityKind } = credentials;
  const { aveThreadId } = credentials;
  const chatContentId = credentials.chatId ?? entityId;
  const isAve = aveThreadId !== undefined;
  const tools: EvaTool[] = [];

  const { assertRepoAccess, resolveDataRepo, resolveEntityTarget } =
    entityAccess(ctx, credentials);

  async function getContext(): Promise<{ userId: string }> {
    return mcpGetContext(ctx, clerkUserId);
  }

  async function getUserRepos(userId: string): Promise<RepoInfo[]> {
    return mcpListUserRepos(ctx, userId);
  }

  async function resolveConvexTarget(
    ref: RepoRef,
    environment: "staging" | "prod",
  ): Promise<RepoCredentials | ReturnType<typeof toolErrorResult>> {
    const target = await resolveDataRepo(ref);
    if ("content" in target) return target;
    const { repoId, userId } = target;

    const repoCreds = await ctx.runAction(
      internal.mcp.nodeActions.getRepoConvexCredentials,
      { repoId, userId, environment },
    );
    if (!repoCreds) {
      const expected =
        environment === "prod"
          ? "PROD_CONVEX_URL and PROD_CONVEX_DEPLOY_KEY"
          : "CONVEX_URL (or NEXT_PUBLIC_CONVEX_URL/VITE_CONVEX_URL) and CONVEX_DEPLOY_KEY";
      throw new Error(
        `Repo ${repoId} has no Convex credentials for environment "${environment}". Ensure ${expected} are set in its env vars in Eva.`,
      );
    }
    return repoCreds;
  }

  const environmentArg = z
    .enum(["staging", "prod"])
    .default("prod")
    .describe(
      '"prod" (default) or "staging" Convex deployment.',
    );

  tools.push(
    defineTool({
      name: "list_repos",
      description:
        'List all GitHub repos you have access to, plus your saved codebase groups. Call this first to discover available repos and their instructions for data routing (e.g. which backend to query for which data), and to find a "group" name for launch_session\'s multi-repo session.',
      mutating: false,
      input: {},
      handler: async () => {
        const { userId } = await getContext();
        const repos = (await getUserRepos(userId)).filter((r) => !r.hidden);

        const [replicaRepoIdList, savedGroups] = await Promise.all([
          ctx.runQuery(internal.mcp.queries.reposWithEnvVar, {
            key: POSTGRES_REPLICA_ENV_KEY,
            repoIds: repos.map((r) => r.id),
          }),
          ctx.runQuery(internal.repoGroups.listForUserInternal, { userId }),
        ]);
        const replicaRepoIds = new Set(replicaRepoIdList);

        const repoList = repos.map((r) => ({
          id: r.id,
          owner: r.owner,
          name: r.name,
          app: r.rootDirectory,
          hasPostgresReplica: replicaRepoIds.has(r.id),
          ...(r.mcpRootPrompt ? { mcpRootPrompt: r.mcpRootPrompt } : {}),
        }));

        const groups = savedGroups.flatMap((g) => {
          if (!g.primaryRepo) return [];
          return [
            {
              name: g.name,
              primary: `${g.primaryRepo.owner}/${g.primaryRepo.name}`,
              linked: g.linkedRepos.map((r) => `${r.owner}/${r.name}`),
            },
          ];
        });

        const rootPrompts = repos
          .filter((r) => r.mcpRootPrompt)
          .map(
            (r) =>
              `[${r.owner}/${r.name}${r.rootDirectory ? ` (${r.rootDirectory})` : ""}]: ${r.mcpRootPrompt}`,
          );

        const payload = { repos: repoList, groups };

        if (rootPrompts.length > 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: JSON.stringify(payload, null, 2),
              },
              {
                type: "text" as const,
                text: `\n---\nRepo instructions:\n${rootPrompts.join("\n")}`,
              },
            ],
          };
        }

        return toolJsonResult(payload);
      },
    }),
  );

  tools.push(
    defineTool({
      name: "list_tables",
      description:
        "List all tables in a repo's Convex deployment with their field definitions, indexes, and inferred shapes.",
      mutating: false,
      input: {
        ...repoRefArgs,
        environment: environmentArg,
      },
      handler: async ({ repoId, repoName, app, environment }) => {
        const target = await resolveConvexTarget(
          { repoId, repoName, app },
          environment,
        );
        if ("content" in target) return target;

        const tables = await ctx.runAction(
          internal.mcp.nodeActions.listTables,
          {
            convexUrl: target.convexUrl,
            deployKey: target.deployKey,
          },
        );

        return toolJsonResult(tables);
      },
    }),
  );

  tools.push(
    defineTool({
      name: "query_table",
      description:
        "Read a page of documents from a Convex table. Returns documents ordered by creation time. Use the continueCursor for pagination.",
      mutating: false,
      input: {
        table: z.string().describe("Table name"),
        order: z
          .enum(["asc", "desc"])
          .default("desc")
          .describe("Sort order by creation time"),
        limit: z
          .number()
          .max(1000)
          .default(100)
          .describe("Max documents to return (default 100, max 1000)"),
        cursor: z
          .string()
          .optional()
          .describe("Pagination cursor from a previous query"),
        ...repoRefArgs,
        environment: environmentArg,
      },
      handler: async ({
        table,
        order,
        limit,
        cursor,
        repoId,
        repoName,
        app,
        environment,
      }) => {
        const target = await resolveConvexTarget(
          { repoId, repoName, app },
          environment,
        );
        if ("content" in target) return target;

        const result = await ctx.runAction(
          internal.mcp.nodeActions.queryTable,
          {
            convexUrl: target.convexUrl,
            deployKey: target.deployKey,
            table,
            order,
            numItems: limit,
            cursor: cursor ?? null,
          },
        );

        return toolJsonResult({
          page: result.page,
          isDone: result.isDone,
          continueCursor: result.continueCursor,
          count: result.page.length,
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "get_document",
      description: "Get a single document by its Convex document ID.",
      mutating: false,
      input: {
        id: z
          .string()
          .describe('The document ID (e.g. "j572abc123..." or "kd83xyz...")'),
        ...repoRefArgs,
        environment: environmentArg,
      },
      handler: async ({ id, repoId, repoName, app, environment }) => {
        if (!/^[a-zA-Z0-9_]+$/.test(id)) {
          return toolErrorResult(
            "Invalid document ID format. IDs should be alphanumeric.",
          );
        }
        const target = await resolveConvexTarget(
          { repoId, repoName, app },
          environment,
        );
        if ("content" in target) return target;

        const result = await ctx.runAction(
          internal.mcp.nodeActions.runTestQuery,
          {
            convexUrl: target.convexUrl,
            deployKey: target.deployKey,
            code: `return await ctx.db.get(${JSON.stringify(id)});`,
          },
        );
        if (!result.ok) return toolErrorResult(result.error);

        const output: { document: unknown; logLines?: string[] } = {
          document: result.value,
        };
        if (result.logLines.length > 0) {
          output.logLines = result.logLines;
        }

        return toolJsonResult(output);
      },
    }),
  );

  tools.push(
    defineTool({
      name: "run_query",
      description: `Run arbitrary read-only Convex query code against a repo's database. This is the most powerful tool — use it for joins, aggregations, filters, and complex data retrieval.

Provide the body of an async handler function. The \`ctx\` object is available with:
- ctx.db.query("tableName") — query a table (supports .filter(), .order(), .collect(), .first(), .take(n))
- ctx.db.get(id) — get a document by ID

Example: "const users = await ctx.db.query('users').collect(); return users.filter(u => u.role === 'admin').length;"`,
      mutating: false,
      input: {
        code: z
          .string()
          .describe(
            "The handler body code. Must return a value. Example: \"return await ctx.db.query('users').collect();\"",
          ),
        ...repoRefArgs,
        environment: environmentArg,
      },
      handler: async ({ code, repoId, repoName, app, environment }) => {
        const target = await resolveConvexTarget(
          { repoId, repoName, app },
          environment,
        );
        if ("content" in target) return target;

        const result = await ctx.runAction(
          internal.mcp.nodeActions.runTestQuery,
          {
            convexUrl: target.convexUrl,
            deployKey: target.deployKey,
            code,
          },
        );
        if (!result.ok) return toolErrorResult(result.error);

        const output: { result: unknown; logLines?: string[] } = {
          result: result.value,
        };
        if (result.logLines.length > 0) {
          output.logLines = result.logLines;
        }

        return toolJsonResult(output);
      },
    }),
  );

  tools.push(
    defineTool({
      name: "count_table",
      description: "Count the total number of documents in a table.",
      mutating: false,
      input: {
        table: z.string().describe("Table name"),
        ...repoRefArgs,
        environment: environmentArg,
      },
      handler: async ({ table, repoId, repoName, app, environment }) => {
        if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table)) {
          return toolErrorResult(
            "Invalid table name. Use alphanumeric characters and underscores.",
          );
        }
        const target = await resolveConvexTarget(
          { repoId, repoName, app },
          environment,
        );
        if ("content" in target) return target;

        const result = await ctx.runAction(
          internal.mcp.nodeActions.runTestQuery,
          {
            convexUrl: target.convexUrl,
            deployKey: target.deployKey,
            code: `const docs = await ctx.db.query(${JSON.stringify(table)}).collect(); return docs.length;`,
          },
        );
        if (!result.ok) return toolErrorResult(result.error);

        return toolJsonResult({ table, count: result.value });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "postgres_query",
      description: `Run read-only SQL against a repo's Postgres read replica (the POSTGRES_READ_REPLICA_URL env var configured for the repo in Eva).

Constraints:
- Read-only: every query runs inside a READ ONLY transaction; writes fail.
- Single statement only — multi-statement SQL (e.g. "SELECT 1; SELECT 2") is rejected.
- 30 second statement timeout.
- Always add a LIMIT — large result sets are truncated to the limit and a ~1 MB byte cap.

For schema discovery, query information_schema (e.g. "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'").`,
      mutating: false,
      input: {
        sql: z
          .string()
          .describe("A single read-only SQL statement to execute."),
        limit: z
          .number()
          .max(1000)
          .default(100)
          .describe("Max rows to return (default 100, max 1000)."),
        ...repoRefArgs,
      },
      handler: async ({ sql, limit, repoId, repoName, app }) => {
        const ref = await resolveDataRepo({ repoId, repoName, app });
        if ("content" in ref) return ref;

        const result = await ctx.runAction(
          internal.mcp.postgres.runPostgresQuery,
          { repoId: ref.repoId, sql, maxRows: limit },
        );

        if (!result.ok) {
          if (result.errorCode === "missing_config") {
            return toolErrorResult(
              `This repo has no Postgres read replica configured. Add a POSTGRES_READ_REPLICA_URL env var in the repo's Secrets settings in Eva (append "?sslmode=require" if the server needs TLS, and mark it as excluded from sandboxes so the URL never reaches task sandboxes).`,
            );
          }
          return toolErrorResult(`Postgres query failed: ${result.error}`);
        }

        return toolJsonResult({
          columns: result.columns,
          rows: result.rows,
          rowCount: result.rowCount,
          truncated: result.truncated,
        });
      },
    }),
  );

  tools.push(
    evaluateTool((input) =>
      ctx.runAction(internal.mcp.evaluate.runEvaluate, input),
    ),
  );

  if (entityKind !== undefined && chatContentId !== undefined) {
    tools.push(
      renderUiTool(async (input) => {
        const outcome = await ctx.runAction(
          internal.mcp.renderUi.composePanel,
          {
            prompt: input.prompt,
            ...(input.title !== undefined ? { title: input.title } : {}),
            blocks: input.blocks,
          },
        );
        if (!outcome.ok) return { ok: false, outcome };

        const panelId = await ctx.runMutation(internal.chatUi.create, {
          entityKind,
          entityId: chatContentId,
          prompt: input.prompt,
          ...(input.title !== undefined ? { title: input.title } : {}),
          spec: outcome.spec,
          elementCount: outcome.elementCount,
        });
        if (panelId === null) {
          return {
            ok: false,
            outcome: {
              ok: false,
              errorCode: "invalid_request",
              error: "This sandbox is not attached to a chat any more.",
            },
          };
        }
        return {
          ok: true,
          panelId,
          elementCount: outcome.elementCount,
          elapsedMs: outcome.elapsedMs,
        };
      }),
    );
  }

  if (entityKind !== undefined && chatContentId !== undefined) {
    tools.push(
      renderHtmlTool((input) =>
        ctx.runMutation(internal.chatHtml.create, {
          entityKind,
          entityId: chatContentId,
          ...input,
        }),
      ),
      reactToMessageTool(({ reaction, ...input }) =>
        ctx.runMutation(internal.messages.setEvaReaction, {
          entityKind,
          entityId: chatContentId,
          key: reaction,
          ...input,
        }),
      ),
    );
  }

  tools.push(
    submitFeedbackTool(async (input): Promise<SubmitFeedbackOutcome> => {
      const { userId } = await getContext();
      if (entityKind !== undefined && chatContentId !== undefined) {
        const feedbackId = await ctx.runMutation(
          internal.feedback.createFromAgent,
          {
            entityKind,
            entityId: chatContentId,
            userId,
            sentiment: input.sentiment,
            comment: input.summary,
          },
        );
        return feedbackId === null
          ? {
              kind: "error",
              result: toolErrorResult(
                "submit_feedback could not store the feedback: this sandbox is not attached to a chat any more.",
              ),
            }
          : { kind: "chat", feedbackId };
      }
      let repoId = scopedRepoId;
      if (input.repoName !== undefined) {
        const resolved = await resolveRepoByName(
          input.repoName,
          input.app,
          userId,
        );
        if ("content" in resolved) return { kind: "error", result: resolved };
        repoId = resolved.repo.id;
      }
      const stored = await ctx.runMutation(
        internal.feedback.createExternalFromAgent,
        {
          userId,
          ...(repoId !== undefined ? { repoId } : {}),
          ...(credentials.client !== undefined
            ? { client: credentials.client }
            : {}),
          sentiment: input.sentiment,
          comment: input.summary,
        },
      );
      return stored.status === "rate_limited"
        ? {
            kind: "error",
            result: toolErrorResult(
              `submit_feedback takes at most ${EXTERNAL_FEEDBACK_DAILY_LIMIT} reports per 24 hours from outside Eva. Do not retry now; tell the user the limit is reached.`,
            ),
          }
        : { kind: "external", feedbackId: stored.feedbackId };
    }),
  );

  const isUnattendedRun =
    !isAve && entityId !== undefined && entityKind === undefined;
  if (isUnattendedRun && scopedRepoId !== undefined) {
    tools.push(
      reportBrokenEnvironmentTool(async (problem) => {
        const { userId } = await getContext();
        const stored = await ctx.runMutation(
          internal.feedback.createExternalFromAgent,
          {
            userId,
            repoId: scopedRepoId,
            sentiment: "negative",
            comment: `Broken environment: ${problem}`,
          },
        );
        if (stored.status === "rate_limited") {
          console.error(
            `[MCP][report_broken_environment] daily limit reached, not stored: entityId=${entityId}`,
          );
        }
      }),
    );
  }

  if (entityKind !== undefined && chatContentId !== undefined) {
    tools.push(
      ...previewTools({
        create: (request) =>
          ctx.runMutation(internal.previewToolCalls.create, {
            entityKind,
            entityId: chatContentId,
            ...request,
          }),
        get: (id) => ctx.runQuery(internal.previewToolCalls.get, { id }),
        expire: (id, error) =>
          ctx.runMutation(internal.previewToolCalls.expire, { id, error }),
      }),
    );
  }

  async function resolveRepoByName(
    repoName: string,
    app: string | undefined,
    userId: string,
  ): Promise<{ repo: RepoInfo } | ReturnType<typeof toolErrorResult>> {
    return matchRepoByName(await getUserRepos(userId), repoName, app);
  }

  async function watchSessionAsAve(sessionId: string): Promise<void> {
    if (aveThreadId === undefined) return;
    await ctx.runAction(internal.mcp.nodeActions.watchCreatedWork, {
      clerkUserId,
      kind: "session",
      id: sessionId,
      aveThreadId,
    });
  }

  const startAtArg = z
    .string()
    .datetime({ offset: true })
    .optional()
    .describe(
      'Project coordinator only: start this session at this time instead of at once ("in 2 days", "Friday at 9"), as an ISO 8601 time with the offset of the person\'s time zone from the turn header, e.g. "2026-12-12T09:00:00+01:00". Must be in the future. Reply with the date and time it starts. The session starts when the code may have changed: write its brief so it stands alone and checks the current state first ("If the flag is already gone, report that and stop.").',
    );

  const linkedRepoNamesArg = z
    .array(z.string())
    .optional()
    .describe(
      'Project coordinator only: other repos this session changes together with its own (same name grammar as repoName). They are checked out in the same sandbox and each gets its own PR. Use it only when one change must land in several repos together.',
    );

  const sessionArgs = {
    title: z
      .string()
      .optional()
      .describe(
        "Short session title. If omitted, the session is titled from its description.",
      ),
    description: z
      .string()
      .describe(
        "The full prompt, plan, or instructions for the session (plain text or markdown)",
      ),
    repoName: z
      .string()
      .optional()
      .describe(
        'Repo name (e.g. "eva" or "vvedantb/eva"). Resolved by matching against your connected repos. Required, except in a project coordinator chat, where it defaults to the project\'s home repo and may name any repo you can access.',
      ),
    baseBranch: z
      .string()
      .optional()
      .describe(
        "Branch to base work off of. If omitted, uses the repo's default base branch.",
      ),
    app: z
      .string()
      .optional()
      .describe(APP_PARAM_DESCRIPTION),
    projectId: z
      .string()
      .optional()
      .describe(
        "Optional project ID (Convex ID from the projects table) to add this session to. In a project chat (the coordinator or one of its sessions) the session joins that project by default when it is in the project's home repo; pass standalone: true to opt out.",
      ),
    standalone: z
      .boolean()
      .optional()
      .describe(
        "Project session chats only: set true to create a session outside the project, for work that is clearly unrelated. Without it, a session made from a project session joins the project and goes to its coordinator.",
      ),
    phaseLabel: z
      .string()
      .optional()
      .describe(
        'Project sessions: the phase this session belongs to (a label like "Phase 1: API"), for grouping only.',
      ),
    linkedRepoNames: linkedRepoNamesArg,
    attachments: forwardAttachmentsArg,
  };

  type SessionInput = {
    title?: string;
    description: string;
    repoName?: string;
    baseBranch?: string;
    app?: string;
    projectId?: string;
    standalone?: boolean;
    phaseLabel?: string;
    linkedRepoNames?: string[];
    attachments?: ForwardAttachments;
  };

  const caller = projectCallerOf(credentials.owner);

  function newSessionProject(input: {
    projectId?: string;
    standalone?: boolean;
  }): Exclude<NewSessionProject, { kind: "refused" }> | ReturnType<typeof toolErrorResult> {
    const resolved = resolveNewSessionProject(caller, input);
    return resolved.kind === "refused"
      ? toolErrorResult(resolved.message)
      : resolved;
  }

  async function coordinatorRepoId(
    repoName: string | undefined,
    app: string | undefined,
    userId: string,
  ): Promise<{ repoId?: string } | ReturnType<typeof toolErrorResult>> {
    if (repoName === undefined) return {};
    const resolved = await resolveRepoByName(repoName, app, userId);
    if ("content" in resolved) return resolved;
    return { repoId: resolved.repo.id };
  }

  async function coordinatorLinkedRepoIds(
    names: readonly string[] | undefined,
    userId: string,
  ): Promise<{ linkedRepoIds?: string[] } | ReturnType<typeof toolErrorResult>> {
    if (names === undefined || names.length === 0) return {};
    if (caller?.role !== "coordinator") {
      return toolErrorResult(
        "linkedRepoNames works only in a project coordinator chat.",
      );
    }
    const repos = await getUserRepos(userId);
    const linkedRepoIds: string[] = [];
    for (const name of names) {
      const resolved = matchRepoByName(repos, name, undefined);
      if ("content" in resolved) return resolved;
      linkedRepoIds.push(resolved.repo.id);
    }
    return { linkedRepoIds };
  }

  async function createProjectSessions(
    projectId: string,
    userId: string,
    sessions: Array<{
      title?: string;
      description?: string;
      repoId?: string;
      linkedRepoIds?: string[];
      phaseLabel?: string;
      model: AIModel;
      startAt?: string;
      attachmentStorageIds?: Id<"_storage">[];
    }>,
  ) {
    return guarded(async () => {
      const created = await ctx.runMutation(
        internal._projects.batches.createTasksFromCoordinator,
        {
          projectId,
          userId,
          tasks: sessions.map(({ startAt, ...session }) => ({
            ...session,
            ...(startAt !== undefined ? { startAt: Date.parse(startAt) } : {}),
          })),
        },
      );
      const scheduled = sessions.filter((session) => session.startAt !== undefined);
      return toolJsonResult({
        projectId,
        sessionIds: created.sessionIds,
        batchIds: created.batchIds,
        sessionCount: created.sessionIds.length,
        status: "created",
        note:
          scheduled.length === 0
            ? "The scheduler starts them all, in the order given."
            : scheduled.length === sessions.length
              ? "Each session starts at its startAt."
              : "Sessions with a startAt start then; the scheduler starts the others now, in the order given.",
      });
    });
  }

  async function createSessionForRepo(
    input: SessionInput,
    userId: string,
    run: boolean,
    project: Exclude<NewSessionProject, { kind: "refused" }>,
    attachmentStorageIds: Id<"_storage">[],
    onSaved: () => void,
  ): Promise<
    | {
        sessionId: string;
        numId?: number;
        repoFullName: string;
        joinedProject: boolean;
      }
    | ReturnType<typeof toolErrorResult>
  > {
    if (input.repoName === undefined) {
      return toolErrorResult('Pass "repoName": which repo the session runs in.');
    }
    const resolved = await resolveRepoByName(input.repoName, input.app, userId);
    if ("content" in resolved) return resolved;
    const { repo } = resolved;

    const projectId = project.kind === "project" ? project.projectId : undefined;
    const { sessionId, joinedProject } = await ctx.runMutation(
      internal._agentTasks.mutations.createAgentTask,
      {
        userId,
        run,
        repoId: repo.id,
        title: input.title,
        description: input.description,
        baseBranch: input.baseBranch || undefined,
        projectId,
        fromProjectTask: project.kind === "project" && project.handToCoordinator,
        phaseLabel: projectId ? input.phaseLabel : undefined,
        attachmentStorageIds,
      },
    );
    onSaved();

    const [numId] = await Promise.all([
      ctx.runQuery(internal.mcp.projectQueries.sessionNumber, { sessionId }),
      watchSessionAsAve(sessionId),
    ]);

    return {
      sessionId,
      numId: numId ?? undefined,
      repoFullName: `${repo.owner}/${repo.name}`,
      joinedProject,
    };
  }

  function projectOutcome(
    project: Exclude<NewSessionProject, { kind: "refused" }>,
    joinedProject: boolean,
  ) {
    if (project.kind !== "project") return {};
    if (joinedProject) return { projectId: project.projectId };
    return {
      note: "The session is standalone, not in the project: it is in a repo other than the project's home repo, which has no project branch. Ask the coordinator with report_to_coordinator if it belongs to the project.",
    };
  }

  tools.push(
    defineTool({
      name: "create_and_start_session",
      description:
        "Create a session on the Eva platform and immediately start its run. Use this to send plans, prompts, or instructions to Eva for autonomous execution against a repo. From a project session's chat the new session joins that project by default and goes to the project coordinator, which starts it. A session in a repo other than the project's home repo stays standalone; pass standalone: true for clearly unrelated work.",
      mutating: true,
      input: sessionArgs,
      handler: async (input) => {
        const { userId } = await getContext();
        const project = newSessionProject(input);
        if ("content" in project) return project;
        if (input.linkedRepoNames !== undefined && input.linkedRepoNames.length > 0) {
          return toolErrorResult(
            "linkedRepoNames works only with create_session or create_sessions_batch in a project coordinator chat.",
          );
        }
        return withForwardedAttachments(
          ctx,
          userId,
          [input.attachments],
          async ([attachmentStorageIds = []], onSaved) => {
            const result = await createSessionForRepo(
              input,
              userId,
              true,
              project,
              attachmentStorageIds,
              onSaved,
            );
            if ("content" in result) return result;

            const handed = result.joinedProject && project.kind === "project" && project.handToCoordinator;
            const schedulerRuns = result.joinedProject && !handed;
            if (!schedulerRuns && !handed) {
              await mcpCallAsUser(
                ctx,
                clerkUserId,
                {
                  type: "mutation",
                  path: "_agentTasks/execution:startExecution",
                  args: { id: result.sessionId },
                },
                jsonValue,
              );
            }

            return toolJsonResult({
              sessionId: result.sessionId,
              numId: result.numId,
              repo: result.repoFullName,
              title: input.title,
              ...projectOutcome(project, result.joinedProject),
              status: handed ? "handed_to_coordinator" : "execution_started",
            });
          },
        );
      },
    }),
  );

  tools.push(
    defineTool({
      name: "create_session",
      description:
        "Create a session on the Eva platform without starting it. Use this to queue work for later review or a later run. In a project coordinator chat the session joins this project and starts at once, or at startAt, with an optional phaseLabel. From a project session's chat the session joins that project by default and goes to the coordinator (a session in a repo other than the project's home repo stays standalone); pass standalone: true for clearly unrelated work. To start an interactive session with a first message now, use launch_session.",
      mutating: true,
      input: { ...sessionArgs, model: mcpNewSessionModelArg, startAt: startAtArg },
      handler: async (input) => {
        const { userId } = await getContext();
        const project = newSessionProject(input);
        if ("content" in project) return project;
        if (input.model !== undefined && caller?.role !== "coordinator") {
          return toolErrorResult(MODEL_COORDINATOR_ONLY);
        }
        if (input.startAt !== undefined && caller?.role !== "coordinator") {
          return toolErrorResult(START_AT_COORDINATOR_ONLY);
        }
        const linked = await coordinatorLinkedRepoIds(
          input.linkedRepoNames,
          userId,
        );
        if ("content" in linked) return linked;
        const repo =
          caller?.role === "coordinator" && project.kind === "project"
            ? await coordinatorRepoId(input.repoName, input.app, userId)
            : null;
        if (repo !== null && "content" in repo) return repo;
        return withForwardedAttachments(
          ctx,
          userId,
          [input.attachments],
          async ([attachmentStorageIds = []], onSaved) => {
            if (repo !== null && project.kind === "project") {
              if (input.model === undefined) return toolErrorResult(MODEL_REQUIRED);
              return createProjectSessions(project.projectId, userId, [
                {
                  title: input.title,
                  description: input.description,
                  ...repo,
                  ...linked,
                  phaseLabel: input.phaseLabel,
                  model: input.model,
                  startAt: input.startAt,
                  attachmentStorageIds,
                },
              ]);
            }
            const result = await createSessionForRepo(
              input,
              userId,
              false,
              project,
              attachmentStorageIds,
              onSaved,
            );
            if ("content" in result) return result;

            return toolJsonResult({
              sessionId: result.sessionId,
              numId: result.numId,
              repo: result.repoFullName,
              title: input.title,
              ...projectOutcome(project, result.joinedProject),
              status: result.joinedProject ? "handed_to_coordinator" : "created",
            });
          },
        );
      },
    }),
  );

  tools.push(
    defineTool({
      name: "create_sessions_batch",
      description: `Create multiple sessions at once, and optionally group them into a project. Each session in the array has a title and a description.

In a project coordinator chat the batch joins this project (do not pass projectTitle): the scheduler starts the sessions at once, in the order given. Each session needs a model that fits how hard it is. Each session may name its own repoName (any repo you can access; default the home repo), linkedRepoNames (other repos the same change must land in), a phaseLabel, a startAt (a session with one starts then, in a batch of its own) and attachments.`,
      mutating: true,
      input: {
        repoName: z
          .string()
          .optional()
          .describe(
            'Repo name (e.g. "eva" or "vvedantb/eva"). Resolved by matching against your connected repos. Required outside a project coordinator chat.',
          ),
        sessions: z
          .array(
            z.object({
              title: z
                .string()
                .optional()
                .describe(
                  "Short session title. If omitted, the session is titled from its description.",
                ),
              description: z
                .string()
                .optional()
                .describe(
                  "Full prompt/instructions for the session. Required when title is omitted.",
                ),
              repoName: z
                .string()
                .optional()
                .describe(
                  "Project coordinator only: this session's repo, any repo you can access. Defaults to the batch repoName, else the home repo.",
                ),
              phaseLabel: z
                .string()
                .optional()
                .describe("Project coordinator only: this session's phase label."),
              linkedRepoNames: linkedRepoNamesArg,
              model: mcpNewSessionModelArg,
              startAt: startAtArg,
              attachments: forwardAttachmentsArg,
            }),
          )
          .describe("Ordered array of sessions to create"),
        projectTitle: z
          .string()
          .optional()
          .describe(
            "If provided, creates a project with this title and adds all sessions to it",
          ),
        baseBranch: z
          .string()
          .optional()
          .describe(
            "Branch to base work off of. If omitted, uses the repo's default base branch.",
          ),
        app: z
          .string()
          .optional()
          .describe(APP_PARAM_DESCRIPTION),
      },
      handler: async (input) => {
        const { userId } = await getContext();
        const attachmentGroups = input.sessions.map((session) => session.attachments);
        if (caller?.role === "coordinator") {
          if (input.projectTitle !== undefined) {
            return toolErrorResult(
              "The project coordinator adds sessions to its own project. Drop projectTitle.",
            );
          }
          const sessions: Parameters<typeof createProjectSessions>[2] = [];
          for (const session of input.sessions) {
            if (session.model === undefined) return toolErrorResult(MODEL_REQUIRED);
            const repo = await coordinatorRepoId(
              session.repoName ?? input.repoName,
              input.app,
              userId,
            );
            if ("content" in repo) return repo;
            const linked = await coordinatorLinkedRepoIds(
              session.linkedRepoNames,
              userId,
            );
            if ("content" in linked) return linked;
            sessions.push({
              title: session.title,
              description: session.description,
              ...repo,
              ...linked,
              phaseLabel: session.phaseLabel,
              model: session.model,
              startAt: session.startAt,
            });
          }
          return withForwardedAttachments(
            ctx,
            userId,
            attachmentGroups,
            (storageIds) =>
              createProjectSessions(
                caller.projectId,
                userId,
                sessions.map((session, index) => ({
                  ...session,
                  attachmentStorageIds: storageIds[index],
                })),
              ),
          );
        }
        if (input.sessions.some((session) => (session.linkedRepoNames?.length ?? 0) > 0)) {
          return toolErrorResult(
            "linkedRepoNames works only in a project coordinator chat.",
          );
        }
        if (input.sessions.some((session) => session.model !== undefined)) {
          return toolErrorResult(MODEL_COORDINATOR_ONLY);
        }
        if (input.sessions.some((session) => session.startAt !== undefined)) {
          return toolErrorResult(START_AT_COORDINATOR_ONLY);
        }
        if (input.repoName === undefined) {
          return toolErrorResult('Pass "repoName": which repo the sessions run in.');
        }
        const resolved = await resolveRepoByName(
          input.repoName,
          input.app,
          userId,
        );
        if ("content" in resolved) return resolved;
        const { repo } = resolved;

        return withForwardedAttachments(
          ctx,
          userId,
          attachmentGroups,
          async (storageIds, onSaved) => {
            const result = await mcpCallAsUser(
              ctx,
              clerkUserId,
              {
                type: "mutation",
                path: "_agentTasks/mutations:createTasksBatch",
                args: {
                  repoId: repo.id,
                  tasks: input.sessions.map((t, index) => ({
                    ...(t.title ? { title: t.title } : {}),
                    ...(t.description ? { description: t.description } : {}),
                    ...((storageIds[index]?.length ?? 0) > 0
                      ? { attachmentStorageIds: storageIds[index] }
                      : {}),
                  })),
                  ...(input.projectTitle
                    ? { projectTitle: input.projectTitle }
                    : {}),
                  ...(input.baseBranch ? { baseBranch: input.baseBranch } : {}),
                },
              },
              z.object({
                sessionIds: z.array(z.string()),
                projectId: z.string().optional(),
              }),
            );

            onSaved();

            for (const sessionId of result.sessionIds) {
              await watchSessionAsAve(sessionId);
            }

            return toolJsonResult({
              repo: repoRefLabel(repo),
              sessionIds: result.sessionIds,
              ...(result.projectId ? { projectId: result.projectId } : {}),
              sessionCount: input.sessions.length,
              status: "created",
            });
          },
        );
      },
    }),
  );

  tools.push(
    defineTool({
      name: "send_chat_message",
      description: `Send a chat message into an EXISTING Eva session or project and run it there, exactly as typing in that chat does. Use this to carry on with a pull request Eva already opened. It never creates a new session or project.

Name the chat by its Convex "id", by its GitHub "prUrl", or by "numId" plus "kind" and a repo. An idle chat starts its sandbox and runs the message straight away; one mid-turn queues it to run next. The reply says which happened.

Sending wakes the chat's preview sandbox. Call stop_sandbox once you are done with it so the VM does not keep running.`,
      mutating: true,
      alwaysLoad: true,
      input: {
        message: z.string().describe("The message to post into the chat."),
        ...entityRefArgs,
        model: mcpModelArg(
          "Runs this turn. Omit to reuse the model that chat last ran on.",
        ),
        account: mcpAccountArg(
          "Omit to keep the account that chat runs on now.",
        ),
        attachments: forwardAttachmentsArg,
      },
      handler: async ({ message, model, account, attachments, ...ref }) => {
        if (message.trim().length === 0) {
          return toolErrorResult("message cannot be empty.");
        }

        const { userId } = await getContext();
        const resolved = await resolveEntityTarget(ref, userId, "message");
        if ("content" in resolved) return resolved;
        const { target } = resolved;
        if (entityId !== undefined && target.targetId === entityId) {
          return toolErrorResult(
            "That is this sandbox's own chat. Reply in your own turn instead of messaging yourself.",
          );
        }
        const recordCoordinatorSend = (projectId: string, sessionId: string) =>
          ctx.runMutation(internal._projects.exchange.recordCoordinatorSend, {
            projectId,
            sessionId,
            message,
          });

        const coordinatorToSession =
          caller?.role === "coordinator" &&
          target.kind === "session" &&
          target.projectId === caller.projectId;
        const crossProject =
          caller?.role === "coordinator" &&
          target.kind === "project" &&
          target.targetId !== caller.projectId;
        if (caller?.role === "coordinator" && !coordinatorToSession && !crossProject) {
          return toolErrorResult(
            "The project coordinator messages its project's sessions and other projects' coordinator chats.",
          );
        }
        let outgoing = message;
        if (caller?.role === "coordinator" && crossProject) {
          const number = await ctx.runQuery(
            internal.mcp.projectQueries.projectNumId,
            { projectId: caller.projectId },
          );
          outgoing = `From project ${number ?? caller.projectId} coordinator: ${message}`;
        }

        return withForwardedAttachments(
          ctx,
          userId,
          [attachments],
          async ([attachmentStorageIds = []], onSaved) => {
            const files =
              attachmentStorageIds.length > 0 ? { attachmentStorageIds } : {};
            if (coordinatorToSession && caller?.role === "coordinator") {
              const answer = await guarded(async () => {
                const outcome = await ctx.runMutation(
                  internal._projects.reports.answerAskAsCoordinator,
                  {
                    sessionId: target.targetId,
                    projectId: caller.projectId,
                    userId,
                    message,
                    ...files,
                  },
                );
                if (outcome === "none") return null;
                if (outcome === "answered_by_person") {
                  return toolErrorResult(
                    "A person already answered this session's question, and the session went on with that answer. Your message was not sent. Send it again only if it adds something.",
                  );
                }
                onSaved();
                await recordCoordinatorSend(caller.projectId, target.targetId);
                return toolJsonResult({
                  ...entitySummary(target),
                  delivered: "started",
                  ...(outcome === "reopened"
                    ? { reopened: true }
                    : { answeredQuestion: true }),
                });
              });
              if (answer !== null) return answer;
            }

            const result = await ctx.runAction(
              internal.mcp.nodeActions.orchestratorSendMessage,
              {
                clerkUserId,
                kind: target.kind,
                id: target.targetId,
                message: outgoing,
                model,
                account,
                ...files,
                ...(credentials.chatId !== undefined
                  ? { excludeChatId: credentials.chatId }
                  : {}),
                aveThreadId,
                sentViaOrchestrator: true,
                systemSender: await mcpCallerSender(ctx, credentials),
                ...(coordinatorToSession && caller?.role === "coordinator"
                  ? {
                      coordinatorTask: {
                        projectId: caller.projectId,
                        sessionId: target.targetId,
                      },
                    }
                  : {}),
              },
            );
            onSaved();
            if (coordinatorToSession && caller?.role === "coordinator") {
              await recordCoordinatorSend(caller.projectId, target.targetId);
            }

            return toolJsonResult({
              ...entitySummary(target),
              delivered: result.delivered,
              ...(attachmentStorageIds.length > 0
                ? { attachments: attachmentStorageIds.length }
                : {}),
              model: result.model,
            });
          },
        );
      },
    }),
  );

  tools.push(
    defineTool({
      name: "create_eva_doc",
      description:
        "Create a design document (PRD) stored on the Eva platform, attached to one of your repos. This is Eva's own document store — NOT a connected repo's database (use get_document for that). When called from a session or project sandbox, the document is linked to that chat: it appears in the chat's Documents tab and in the repo Documents list.",
      mutating: true,
      input: {
        repoName: z
          .string()
          .describe(
            'Repo to attach the doc to (e.g. "eva" or "vvedantb/eva"). Resolved against your connected repos.',
          ),
        title: z.string().describe("Document title"),
        content: z.string().describe("Document body as markdown"),
        app: z
          .string()
          .optional()
          .describe(APP_PARAM_DESCRIPTION),
      },
      handler: async ({ repoName, title, content, app }) => {
        const { userId } = await getContext();
        const resolved = await resolveRepoByName(repoName, app, userId);
        if ("content" in resolved) return resolved;
        const { repo } = resolved;

        const docId = await mcpCallAsUser(
          ctx,
          clerkUserId,
          {
            type: "mutation",
            path: "docs:create",
            args: {
              repoId: repo.id,
              title,
              content,
              ...(entityKind !== undefined && entityId !== undefined
                ? { source: chatSourceArg(entityKind, entityId) }
                : {}),
            },
          },
          z.string(),
        );
        if (entityKind !== undefined && chatContentId !== undefined) {
          await ctx.runMutation(internal.docs.anchorToChat, {
            docId,
            entityKind,
            entityId: chatContentId,
          });
        }

        return toolJsonResult({
          docId,
          repo: repoRefLabel(repo),
          title,
          status: "created",
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "get_eva_doc",
      description:
        "Get a single Eva design document (PRD) by its Eva doc ID. Returns null if it does not exist or you lack access.",
      mutating: false,
      input: {
        docId: z
          .string()
          .describe("The Eva doc ID (from create_eva_doc or list_eva_docs)"),
      },
      handler: async ({ docId }) => {
        await getContext();
        const doc = await mcpCallAsUser(
          ctx,
          clerkUserId,
          { type: "query", path: "docs:get", args: { id: docId } },
          jsonValue,
        );
        return toolJsonResult({ document: doc });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "list_eva_docs",
      description:
        "List all Eva design documents (PRDs) attached to one of your repos.",
      mutating: false,
      input: {
        repoName: z
          .string()
          .optional()
          .describe(
            'Repo whose docs to list (e.g. "eva"). Resolved against your connected repos. Required unless scope is "project".',
          ),
        app: z
          .string()
          .optional()
          .describe(APP_PARAM_DESCRIPTION),
        kind: z
          .enum(["document", "pr-recap"])
          .optional()
          .describe("Filter by doc kind. Omit to list all docs."),
        scope: z
          .enum(["project"])
          .optional()
          .describe(
            'In a project chat (its coordinator or one of its sessions): "project" lists the docs of the project and of every session in it, the summary included.',
          ),
      },
      handler: async ({ repoName, app, kind, scope }) => {
        const { userId } = await getContext();
        if (scope === "project") {
          if (caller === undefined) {
            return toolErrorResult('scope "project" works only in a project chat.');
          }
          const docs = await mcpCallAsUser(
            ctx,
            clerkUserId,
            {
              type: "query",
              path: "docs:listForSource",
              args: { source: { kind: "project", projectId: caller.projectId } },
            },
            jsonValue,
          );
          return toolJsonResult({ projectId: caller.projectId, docs });
        }
        if (repoName === undefined) {
          return toolErrorResult('Pass "repoName", or scope "project" in a project chat.');
        }
        const resolved = await resolveRepoByName(repoName, app, userId);
        if ("content" in resolved) return resolved;
        const { repo } = resolved;

        const docs = await mcpCallAsUser(
          ctx,
          clerkUserId,
          {
            type: "query",
            path: "docs:list",
            args: { repoId: repo.id, ...(kind !== undefined ? { kind } : {}) },
          },
          jsonValue,
        );
        return toolJsonResult({ repo: repoRefLabel(repo), docs });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "update_eva_doc",
      description:
        "Update an Eva design document (PRD). Only the fields you pass are changed.",
      mutating: true,
      input: {
        docId: z.string().describe("The Eva doc ID to update"),
        title: z.string().optional().describe("New title"),
        content: z.string().optional().describe("New markdown body"),
        description: z.string().optional().describe("New short description"),
      },
      handler: async ({ docId, title, content, description }) => {
        await getContext();
        const refusal = await siblingRowRefusal(ctx, caller, "docs", docId);
        if (refusal) return refusal;
        await mcpCallAsUser(
          ctx,
          clerkUserId,
          {
            type: "mutation",
            path: "docs:update",
            args: {
              id: docId,
              ...(title !== undefined ? { title } : {}),
              ...(content !== undefined ? { content } : {}),
              ...(description !== undefined ? { description } : {}),
            },
          },
          z.null(),
        );
        return toolJsonResult({ docId, status: "updated" });
      },
    }),
  );

  async function getUserTeams(
    userId: string,
  ): Promise<{ id: string; name: string }[]> {
    return ctx.runQuery(internal.mcp.queries.listUserTeams, { userId });
  }

  async function resolveTeam(
    teamId: string | undefined,
    userId: string,
  ): Promise<{ teamId: string } | ReturnType<typeof toolErrorResult>> {
    const teams = await getUserTeams(userId);
    if (teams.length === 0) {
      return toolErrorResult(
        "You are not a member of any team. Create a team in Eva before saving artifacts.",
      );
    }

    let chosen: { id: string; name: string } | undefined;
    if (teamId) {
      chosen = teams.find((t) => t.id === teamId);
      if (!chosen) {
        const available = teams.map((t) => `${t.name} (${t.id})`).join(", ");
        return toolErrorResult(
          `Team "${teamId}" not found or you are not a member. Your teams: ${available}`,
        );
      }
    } else if (teams.length === 1) {
      chosen = teams[0];
    } else {
      const available = teams.map((t) => `${t.name} (${t.id})`).join(", ");
      return toolErrorResult(
        `You belong to multiple teams. Pass teamId to choose one (call list_teams). Your teams: ${available}`,
      );
    }

    if (!chosen) return toolErrorResult("Could not resolve a team.");
    return { teamId: chosen.id };
  }

  tools.push(
    defineTool({
      name: "list_teams",
      description:
        "List the teams you belong to on Eva. Use this to find a teamId for create_artifact.",
      mutating: false,
      input: {},
      handler: async () => {
        const { userId } = await getContext();
        const teams = await getUserTeams(userId);
        return toolJsonResult(teams);
      },
    }),
  );

  tools.push(
    defineTool({
      name: "list_work_profiles",
      description:
        "List teammates and what they own so you can route a clarification. Returns each non-personal team's directory: userId, name, role (business/dev/designer), headline, owns, askMeAbout. Call this before ask_teammate when you do not already know who to ping.",
      mutating: false,
      input: {},
      handler: async () => {
        const { userId } = await getContext();
        const teams = await ctx.runQuery(internal.workProfiles.listForAgent, {
          userId,
        });
        if (teams.length === 0) {
          return toolJsonResult({
            teams: [],
            note: "No shared team directory. Ask in this chat instead.",
          });
        }
        return toolJsonResult({ teams });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "ask_teammate",
      description:
        "Route a clarification to one or more teammates as a group thread (they answer from Manager Ave) that any of them can answer. Non-blocking: posts the question, notifies them, and returns immediately — do not wait, and do not also dump the question only in this chat. The first reply is injected back into this session or project and wakes the run. Omit userIds and Eva picks the right people automatically; pass userIds from list_work_profiles when you already know who owns the decision, or role to narrow the pool. Defaults to the current chat as the source. Always pass context so they know what is being built and why you need the call.",
      mutating: true,
      input: {
        question: z.string().describe("The question for the teammate."),
        context: z
          .string()
          .describe(
            "Background they need before answering: what is being built, why this decision matters, constraints or options already in play. Not just a restatement of the question.",
          ),
        topicKey: z
          .string()
          .describe(
            'Stable slug for this topic, e.g. "empty-state-copy". Follow-ups with the same topic append to the same thread.',
          ),
        role: z
          .enum(["business", "dev", "designer"])
          .optional()
          .describe("Job function to route to when userId is omitted."),
        userIds: z
          .array(z.string())
          .optional()
          .describe(
            "Teammate user ids from list_work_profiles. Omit to let Eva pick who should answer.",
          ),
        sourceKind: z
          .enum(MCP_ENTITY_KINDS)
          .optional()
          .describe("Override the source chat. Defaults to this sandbox."),
        sourceId: z
          .string()
          .optional()
          .describe("Override the source chat id. Defaults to this sandbox."),
      },
      handler: async ({
        question,
        context,
        topicKey,
        role,
        userIds,
        sourceKind,
        sourceId,
      }) => {
        const { userId: actorId } = await getContext();
        const kind = sourceKind ?? entityKind;
        const id = sourceId ?? entityId;
        if (!kind || !id) {
          return toolErrorResult(
            "No source chat. Pass sourceKind and sourceId, or call this from a session or project sandbox.",
          );
        }
        const result = await ctx.runAction(
          internal.routedThreadRouting.askRouted,
          {
            userId: actorId,
            sourceKind: kind,
            sourceId: id,
            question,
            context,
            topicKey,
            role,
            assigneeUserIds: userIds,
          },
        );
        if (!result.ok) {
          return toolErrorResult(
            result.candidates
              ? `${result.error} Candidates: ${result.candidates
                  .map((c) => `${c.name} (${c.userId})`)
                  .join(", ")}`
              : result.error,
          );
        }
        return toolJsonResult(result);
      },
    }),
  );

  tools.push(
    defineTool({
      name: "create_artifact",
      description: `Save an HTML artifact to Eva and get back a hosted link to view it.

Provide a self-contained HTML document (inline CSS/JS, or CDN links). Eva hosts it in a sandboxed iframe at the returned viewUrl, viewable by members of the bound team while signed in to Eva.

For persistent state use window.cowork.state (localStorage is in-memory only):
- await cowork.state.ready — resolves once the saved state has loaded
- cowork.state.get(key, opts?) / cowork.state.all(opts?) — synchronous reads after ready
- await cowork.state.set(key, jsonValue, opts?) / await cowork.state.remove(key, opts?)
- cowork.state.subscribe(fn) — fn(snapshot) on every change, including other viewers' writes; returns an unsubscribe function
opts = { scope: "user" } (default, private to each viewer) or { scope: "shared" } (one copy for the whole team). Limits: 200 keys per scope, 64 KB per value.

From a session or project sandbox, the artifact links to that chat: a card under your reply, the chat's Artifacts tab, and the main Artifacts page.

Do not use this for recordings, screen captures or screenshots. Save those under repo-root recordings/ or screenshots/ and leave them on disk; Eva attaches them to the chat.`,
      mutating: true,
      input: {
        name: z.string().describe("Artifact name/title"),
        html: z
          .string()
          .describe("The full, self-contained HTML document to host"),
        description: z
          .string()
          .optional()
          .describe("Optional short description"),
        teamId: z
          .string()
          .optional()
          .describe(
            "Team to bind the artifact to (from list_teams). Optional if you belong to exactly one team.",
          ),
        declaredTools: z
          .array(z.string())
          .optional()
          .describe(
            "Optional list of Eva MCP tool names the artifact calls (advisory).",
          ),
      },
      handler: async ({ name, html, description, teamId, declaredTools }) => {
        const { userId } = await getContext();
        const resolved = await resolveTeam(teamId, userId);
        if ("content" in resolved) return resolved;

        const result = await ctx.runAction(
          internal.mcp.nodeActions.createArtifact,
          {
            clerkUserId,
            name,
            html,
            description,
            boundTeamId: resolved.teamId,
            declaredTools: declaredTools ?? [],
            ...(entityKind !== undefined && entityId !== undefined
              ? { sourceKind: entityKind, sourceId: entityId }
              : {}),
          },
        );
        if (entityKind !== undefined && chatContentId !== undefined) {
          await ctx.runMutation(internal.artifacts.anchorToChat, {
            artifactId: result.artifactId,
            entityKind,
            entityId: chatContentId,
          });
        }

        return toolJsonResult({
          artifactId: result.artifactId,
          viewUrl: result.viewUrl,
          name,
          status: "created",
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "get_artifact",
      description:
        "Get a saved Eva artifact by its ID, including its hosted view URL.",
      mutating: false,
      input: {
        artifactId: z
          .string()
          .describe("The artifact ID (from create_artifact or list_artifacts)"),
      },
      handler: async ({ artifactId }) => {
        await getContext();
        const result = await ctx.runAction(
          internal.mcp.nodeActions.getArtifact,
          {
            clerkUserId,
            artifactId,
          },
        );
        if (result === null) return toolJsonResult({ artifact: null });
        return toolJsonResult(result);
      },
    }),
  );

  tools.push(
    defineTool({
      name: "list_artifacts",
      description:
        'List all Eva artifacts across the teams you belong to, each with its hosted view URL. In a project chat, scope "project" lists only the artifacts of the project and its sessions.',
      mutating: false,
      input: {
        scope: z
          .enum(["project"])
          .optional()
          .describe(
            '"project": only this project\'s artifacts and its sessions\' (project chats only).',
          ),
      },
      handler: async ({ scope }) => {
        await getContext();
        if (scope === "project") {
          if (caller === undefined) {
            return toolErrorResult('scope "project" works only in a project chat.');
          }
          const artifacts = await mcpCallAsUser(
            ctx,
            clerkUserId,
            {
              type: "query",
              path: "artifacts:listForSource",
              args: { source: { kind: "project", projectId: caller.projectId } },
            },
            jsonValue,
          );
          return toolJsonResult({ projectId: caller.projectId, artifacts });
        }
        const artifacts = await ctx.runAction(
          internal.mcp.nodeActions.listArtifacts,
          { clerkUserId },
        );
        return toolJsonResult({ artifacts });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "upload_media",
      description: `Host a sandbox file (screenshot, recording, image) so it can be embedded outside Eva — e.g. in a GitHub PR comment or a Linear issue. Returns a one-time uploadUrl: POST the raw bytes to it from the sandbox (\`curl -s -X POST '<uploadUrl>' -H 'Content-Type: image/png' --data-binary @screenshots/before.png\`), read the storageId from the JSON response, then call get_media_url with that storageId to get the permanent public URL.

Do NOT use this instead of leaving files in recordings/ / screenshots/ for chat — Eva attaches those automatically.`,
      mutating: true,
      input: {},
      handler: async () => {
        await getContext();
        const uploadUrl = await ctx.runMutation(
          internal.mcp.media.generateUploadUrl,
          {},
        );
        return toolJsonResult({ uploadUrl });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "get_media_url",
      description:
        "Exchange a storageId from upload_media for the file's permanent public URL (plus contentType/size). Embed the URL in PR comments (`![before](url)`) or pass it to external APIs like Linear attachments.",
      mutating: false,
      input: {
        storageId: z
          .string()
          .describe("The storageId returned by upload_media's JSON response"),
      },
      handler: async ({ storageId }) => {
        await getContext();
        const result = await ctx.runQuery(internal.mcp.media.getUrl, {
          storageId,
        });
        if (result === null) return toolErrorResult("Unknown storageId.");
        return toolJsonResult(result);
      },
    }),
  );

  function requireBrowserSession():
    | { sessionId: string }
    | ReturnType<typeof toolErrorResult> {
    if (entityKind !== "session" || entityId === undefined) {
      return toolErrorResult(
        "browser_* tools require a session sandbox (token has no session).",
      );
    }
    return { sessionId: entityId };
  }

  tools.push(
    defineTool({
      name: "browser_start",
      description:
        "Start the sandbox's shared desktop Chrome (CDP on port 9222) so the user can watch live in the Browser tab. Then run `agent-browser connect 9222` once and use agent-browser commands against that browser.",
      mutating: true,
      input: {},
      handler: async () => {
        const browser = requireBrowserSession();
        if ("content" in browser) return browser;

        const result = await ctx.runAction(
          internal.sandbox.startDesktopForBrowserEntity,
          { sessionId: browser.sessionId, clerkUserId },
        );
        if (!result.ok) return toolErrorResult(result.message);
        return {
          content: [{ type: "text" as const, text: result.message }],
        };
      },
    }),
  );

  tools.push(
    defineTool({
      name: "browser_lock",
      description:
        "Signal that you are actively driving the shared browser. Switches the user's UI to the Browser tab and shows a takeover overlay. Call before interacting; pair with browser_unlock when done.",
      mutating: true,
      input: {},
      handler: async () => {
        const browser = requireBrowserSession();
        if ("content" in browser) return browser;

        await ctx.runMutation(internal.mcp.browserLock.setAgentBrowsingAt, {
          sessionId: browser.sessionId,
          locked: true,
        });
        return toolJsonResult({ locked: true });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "browser_unlock",
      description:
        "Clear the agent-browsing soft lock so the user can interact freely in the Browser/Computer tab again.",
      mutating: true,
      input: {},
      handler: async () => {
        const browser = requireBrowserSession();
        if ("content" in browser) return browser;

        await ctx.runMutation(internal.mcp.browserLock.setAgentBrowsingAt, {
          sessionId: browser.sessionId,
          locked: false,
        });
        return toolJsonResult({ locked: false });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "request_local_computer",
      description:
        "Wake the user's Grok Bot via their saved webhook when you need their local computer (outside this Vercel sandbox): local files, local apps, or a command on their laptop. Requires Settings → Grok Bot. A 200 only means the Bot started a run — it does not return the result and you must not claim the work finished. The laptop and Grok Bot desktop app must be available if the task needs local execution (default is ask-every-time).",
      mutating: true,
      input: {
        task: z
          .string()
          .describe(
            "Instruction for Grok Bot. Be specific about the local outcome you need.",
          ),
      },
      handler: async ({ task }) => {
        const { userId } = await getContext();
        const result = await ctx.runAction(
          internal.grokBotActions.callWebhook,
          {
            userId,
            task,
          },
        );
        if (!result.accepted) {
          return toolErrorResult(result.message);
        }
        return toolJsonResult(result);
      },
    }),
  );

  tools.push(
    sendEmailTool(async (input) => {
      const { userId } = await getContext();
      return ctx.runAction(internal.mcp.sendEmail.runSendEmail, {
        userId,
        ...input,
      });
    }),
  );

  tools.push(
    defineTool({
      name: "get_skill",
      description:
        "Fetch the instructions for an Eva system skill (e.g. eva-ask, eva-plan, eva-capture). The stub SKILL.md in .agents/skills points here so the instructions stay current and are tailored to this repo.",
      mutating: false,
      input: {
        name: z
          .string()
          .describe('System skill name, e.g. "eva-capture" or "eva-audit".'),
        repoName: z
          .string()
          .optional()
          .describe(
            'Repo name (e.g. "eva" or "vvedantb/eva"). Only needed outside an Eva sandbox — inside one the repo is taken from the token.',
          ),
        app: z
          .string()
          .optional()
          .describe(APP_PARAM_DESCRIPTION),
      },
      handler: async ({ name, repoName, app }) => {
        const { userId } = await getContext();

        let repoId = scopedRepoId;
        if (!repoId) {
          if (!repoName) {
            return toolErrorResult(
              'get_skill needs a "repoName" when called outside an Eva sandbox.',
            );
          }
          const resolved = await resolveRepoByName(repoName, app, userId);
          if ("content" in resolved) return resolved;
          repoId = resolved.repo.id;
        }
        await assertRepoAccess(repoId, userId);

        const result = await ctx.runQuery(
          internal.repoSystemSkills.resolveForMcp,
          { repoId, name },
        );
        if (result.status === "repo_not_found") {
          return toolErrorResult(`Repo ${repoId} was not found.`);
        }
        if (result.status === "not_installed") {
          return toolErrorResult(
            `The skill "${name}" is not installed on this repo. Install it in Eva under Settings → Skills, then try again.`,
          );
        }
        return {
          content: [{ type: "text" as const, text: result.content }],
        };
      },
    }),
  );

  tools.push(...fleetTools(credentials, ctx));

  tools.push(...entityTools(credentials, ctx));

  tools.push(...chatSelfTools(credentials, ctx));
  tools.push(...attachmentTools(credentials, ctx));
  tools.push(...chatContentTools(credentials, ctx));
  tools.push(...workTools(credentials, ctx));
  tools.push(...projectTools(credentials, ctx));
  tools.push(...projectPreviewTools(credentials, ctx));
  tools.push(...routineTools(credentials, ctx));
  tools.push(...automationTools(credentials, ctx));
  tools.push(...tabQueueTools(credentials, ctx));
  tools.push(...agentInteractionTools(credentials, ctx));

  if (isAve) {
    tools.push(...orchestratorTools(credentials, ctx));
    tools.push(...orchestratorQuestionTools(credentials, ctx));
    return tools.filter((tool) => AVE_TOOL_NAMES.has(tool.name));
  }

  return applyProjectToolPolicy(tools, caller);
}

export function buildVisibleTools(
  credentials: McpCredentials,
  ctx: ActionCtx,
  askTeammates: boolean,
): EvaTool[] {
  return buildTools(credentials, ctx).filter(
    (tool) => askTeammates || !ASK_TEAMMATE_TOOL_NAMES.has(tool.name),
  );
}
