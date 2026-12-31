import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import { z } from "zod";
import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { entityHref } from "@eva/shared";
import {
  APP_PARAM_DESCRIPTION,
  matchRepoByName,
  mcpGetContext,
  mcpListUserRepos,
  repoRefLabel,
  resolveAveThreadId,
  mcpAccountArg,
  mcpCallAsUser,
  mcpModelArg,
  mcpCallerSender,
  type McpCredentials,
  type RepoInfo,
} from "./toolShared";
import { defineTool, type EvaTool } from "./registry";
import { withSelfDefault, type EntityRef } from "./entityRef";
import { MCP_ENTITY_KINDS, projectCallerOf } from "./projectScope";

const agentKindArg = z
  .enum(MCP_ENTITY_KINDS)
  .describe(
    'Which kind of agent: "session" (any session, in a project or not) or "project" (a project\'s coordinator chat).',
  );

const agentIdArg = z
  .string()
  .describe("The agent's Convex id, as returned by list_agents.");

const modelArg = mcpModelArg(
  "Omit to reuse the agent's own model. A model from another provider switches the agent to it, and its next turn is caught up on the conversation so far.",
);

function fleetHelpers(credentials: McpCredentials, ctx: ActionCtx) {
  const { clerkUserId, aveThreadId } = credentials;

  async function resolveRepoScope(
    repoName: string | undefined,
    app: string | undefined,
    userId: string,
  ): Promise<{ repos: RepoInfo[] } | ReturnType<typeof toolErrorResult>> {
    const repos = await mcpListUserRepos(ctx, userId);
    if (!repoName) return { repos };
    const matched = matchRepoByName(repos, repoName, app);
    if ("content" in matched) return matched;
    return { repos: [matched.repo] };
  }

  async function resolveWatchThreadId(): Promise<
    string | ReturnType<typeof toolErrorResult>
  > {
    const threadId = await resolveAveThreadId(ctx, credentials);
    if (threadId === undefined) {
      return toolErrorResult(
        "No Manager Ave chat to wake when this agent finishes. Send Manager Ave a message in Eva first, then retry — or poll get_agent_state. An MCP client cannot be woken itself.",
      );
    }
    return threadId;
  }

  return {
    clerkUserId,
    aveThreadId,
    resolveRepoScope,
    resolveWatchThreadId,
  };
}

export function fleetTools(
  credentials: McpCredentials,
  ctx: ActionCtx,
): EvaTool[] {
  const tools: EvaTool[] = [];
  const { clerkUserId, aveThreadId, resolveRepoScope, resolveWatchThreadId } =
    fleetHelpers(credentials, ctx);
  const { entityId } = credentials;
  const caller = projectCallerOf(credentials.owner);

  tools.push(
    defineTool({
      name: "list_agents",
      description:
        "List the other Eva sessions under your user across every repo you can access, project sessions included. Use this first to find an agent id for get_agent_state, send_agent_message, or stop_agent. Each row has \"status\" (the work status: draft, todo, in_progress, …), \"sandboxStatus\" and \"projectId\" for a project session. Your own chat is never listed.",
      mutating: false,
      input: {
        repoName: z
          .string()
          .optional()
          .describe(
            'Limit to one repo (e.g. "eva" or "vvedantb/eva"). Omit to list agents across all your repos.',
          ),
        app: z
          .string()
          .optional()
          .describe(APP_PARAM_DESCRIPTION),
        includeIdle: z
          .boolean()
          .default(false)
          .describe(
            "By default only agents with a turn in flight are returned. Set true to also include idle and not-yet-started sessions.",
          ),
        scope: z
          .enum(["project"])
          .optional()
          .describe(
            'In a project chat (its coordinator or one of its sessions): "project" returns every session of this project with its path (for links), state, phase, repo, PR state and link, needs-you reason and open question. Read-only.',
          ),
      },
      handler: async ({ repoName, app, includeIdle, scope }) => {
        const { userId } = await mcpGetContext(ctx, clerkUserId);
        if (scope === "project") {
          if (caller === undefined) {
            return toolErrorResult('scope "project" works only in a project chat.');
          }
          const sessions = await ctx.runQuery(
            internal.mcp.projectQueries.projectSessionTable,
            { projectId: caller.projectId, userId },
          );
          return toolJsonResult({
            projectId: caller.projectId,
            sessions,
            count: sessions.length,
          });
        }
        const repoScope = await resolveRepoScope(repoName, app, userId);
        if ("content" in repoScope) return repoScope;

        const repoLabels = new Map(
          repoScope.repos.map((repo) => [repo.id, repoRefLabel(repo)]),
        );
        const sessions = await ctx.runQuery(
          internal.mcp.queries.listAgentSessions,
          {
            userId,
            repoIds: repoScope.repos.map((repo) => repo.id),
            includeIdle,
            seesPrivate: credentials.seesPrivate,
          },
        );
        const agents = sessions
          .filter((agent) => agent.id !== entityId)
          .map(({ repoId, ...agent }) => ({
            ...agent,
            repo: repoLabels.get(repoId) ?? repoId,
          }));

        return toolJsonResult({ agents, count: agents.length });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "get_agent_state",
      description:
        'Inspect one agent in depth: status, whether a turn is in flight, what it is doing right now ("currentActivity": the total step count and the newest steps, without their output), the tail of its transcript, how many messages are queued behind it, its preview deployment, and every pull request it holds ("pullRequests", primary first). Long messages are truncated. Name no agent and it reads the chat you are running in. For a project, "status" is its stage (todo, in_progress; done only once a person marked it Done), and the transcript is its sandbox chat.',
      mutating: false,
      input: {
        kind: agentKindArg.optional(),
        id: agentIdArg.optional(),
        transcriptTail: z
          .number()
          .min(0)
          .max(50)
          .default(10)
          .describe(
            "How many of the most recent user and assistant messages to return. Sandbox and status alerts are left out.",
          ),
      },
      handler: async ({ transcriptTail, ...ref }) => {
        const own = withSelfDefault<EntityRef>({}, credentials);
        const { kind, id } = withSelfDefault(ref, credentials);
        if (kind === undefined || id === undefined) {
          return toolErrorResult('Name the agent: pass "kind" and "id", as returned by list_agents.');
        }
        await mcpGetContext(ctx, clerkUserId);
        const state = await ctx.runAction(
          internal.mcp.nodeActions.orchestratorGetAgentState,
          {
            clerkUserId,
            kind,
            id,
            chatId: id === own.id ? credentials.chatId : undefined,
            transcriptTail,
          },
        );
        return toolJsonResult({ agent: state });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "stop_agent",
      description:
        'Cancel the agent\'s in-flight turn. WARNING: cancelling a session immediately starts its next queued message, so stopping a session with a backlog does not leave it idle — check get_agent_state first and expect to stop it again. For a project this stops its coordinator chat. A project\'s sessions are their own agents: stop each with kind "session".',
      mutating: true,
      input: {
        kind: agentKindArg,
        id: agentIdArg,
      },
      handler: async ({ kind, id }) => {
        await mcpGetContext(ctx, clerkUserId);
        if (caller?.role === "coordinator") {
          const projectId =
            kind === "session"
              ? await ctx.runQuery(
                  internal.mcp.projectQueries.sessionProjectId,
                  { sessionId: id },
                )
              : null;
          if (projectId === null || projectId !== caller.projectId) {
            return toolErrorResult(
              "The project coordinator stops only its own project's sessions.",
            );
          }
        }
        await ctx.runAction(internal.mcp.nodeActions.orchestratorStopAgent, {
          clerkUserId,
          kind,
          id,
        });
        return toolJsonResult({ kind, id, status: "cancel_requested" });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "launch_session",
      description:
        "Start a new interactive session in any repo you can access and send it a first message. The session boots its own sandbox and runs the message as soon as that sandbox is ready. Manager Ave is notified when it finishes; other callers use watch_agent. Called from a session, the new session joins your project; a standalone caller and the new session become a new project.",
      mutating: true,
      input: {
        repoName: z
          .string()
          .describe(
            'Repo to open the session in (e.g. "eva" or "vvedantb/eva"). Resolved against your connected repos.',
          ),
        app: z
          .string()
          .optional()
          .describe(APP_PARAM_DESCRIPTION),
        title: z
          .string()
          .optional()
          .describe("Session title. A title is generated if omitted."),
        message: z
          .string()
          .describe("The first message to run in the session."),
        baseBranch: z
          .string()
          .optional()
          .describe(
            "Branch to base work off of. If omitted, uses the repo's default base branch.",
          ),
        linkedRepos: z
          .array(z.string())
          .optional()
          .describe(
            'Extra repos to clone into the same sandbox beside repoName, each on its own branch and PR (e.g. ["eva", "vvedantb/other-repo"]). Same "name" or "owner/name" grammar as repoName. Mutually exclusive with "group".',
          ),
        group: z
          .string()
          .optional()
          .describe(
            'Name of a saved codebase group (see list_repos) whose linked repos prefill the selection. Its saved primary repo must match repoName. Mutually exclusive with "linkedRepos".',
          ),
        installDependencies: z
          .boolean()
          .optional()
          .describe(
            "Whether linked repos install dependencies on clone. Defaults to true.",
          ),
        computer: z
          .string()
          .optional()
          .describe(
            "Name or id of one of the user's own computers, to run the chat there. Use it only when the owner of the computer asks. It is refused in a turn that a teammate, another agent or Eva started. The chat is private to the user and joins no project. Omit for the cloud.",
          ),
        account: mcpAccountArg(
          "Omit to use your own account for the repo's default model.",
        ),
      },
      handler: async ({
        repoName,
        app,
        title,
        message,
        baseBranch,
        linkedRepos,
        group,
        installDependencies,
        computer,
        account,
      }) => {
        const { userId } = await mcpGetContext(ctx, clerkUserId);
        const repos = await mcpListUserRepos(ctx, userId);
        const matched = matchRepoByName(repos, repoName, app);
        if ("content" in matched) return matched;
        const { repo } = matched;

        if (linkedRepos && linkedRepos.length > 0 && group) {
          return toolErrorResult(
            'Pass "linkedRepos" or "group", not both — they are two ways to pick the same session\'s extra repos.',
          );
        }

        let linkedRepoIds: string[] | undefined;
        if (linkedRepos && linkedRepos.length > 0) {
          linkedRepoIds = [];
          for (const linkedName of linkedRepos) {
            const matchedLinked = matchRepoByName(repos, linkedName, undefined);
            if ("content" in matchedLinked) return matchedLinked;
            linkedRepoIds.push(matchedLinked.repo.id);
          }
        }

        let repoGroupId: string | undefined;
        if (group) {
          const groups = await ctx.runQuery(
            internal.repoGroups.listForUserInternal,
            { userId },
          );
          const normalized = group.trim().toLowerCase();
          const matches = groups.filter(
            (g) => g.name.toLowerCase() === normalized,
          );
          if (matches.length === 0) {
            const available = groups.map((g) => g.name).join(", ") || "(none)";
            return toolErrorResult(
              `Codebase group "${group}" not found. Your groups: ${available}`,
            );
          }
          if (matches.length > 1) {
            return toolErrorResult(
              `Multiple codebase groups are named "${group}". Rename one in Eva to disambiguate.`,
            );
          }
          const [found] = matches;
          if (found.primaryRepoId !== repo.id) {
            const primaryLabel = found.primaryRepo
              ? `${found.primaryRepo.owner}/${found.primaryRepo.name}`
              : "a repo you can no longer reach";
            return toolErrorResult(
              `Codebase group "${group}" is saved for ${primaryLabel}, not ${repoRefLabel(repo)}. Pass repoName="${primaryLabel}", or drop "group".`,
            );
          }
          repoGroupId = String(found._id);
        }

        let providerAccountId: string | null | undefined;
        if (account !== undefined) {
          const resolved = await ctx.runQuery(
            internal.mcp.queries.resolveMcpProviderAccount,
            { account, scope: { kind: "creator", userId, repoId: repo.id } },
          );
          if (!resolved.ok) return toolErrorResult(resolved.error);
          providerAccountId = resolved.providerAccountId;
        }

        let computerId: string | undefined;
        if (computer !== undefined) {
          if (!credentials.seesPrivate) {
            return toolErrorResult(
              "Only the owner of a computer can have a chat started on it, with their own message to an agent that they started. Ask them to send that message here, or to pick the computer in the New dialog.",
            );
          }
          const resolved = await ctx.runQuery(
            internal.mcp.privateChats.findComputer,
            { computer, userId, now: Date.now() },
          );
          if (!resolved.ok) return toolErrorResult(resolved.error);
          computerId = resolved.computerId;
        }

        const created = await ctx.runAction(
          internal.mcp.nodeActions.orchestratorCreateSession,
          {
            clerkUserId,
            repoId: repo.id,
            title,
            message,
            baseBranch,
            aveThreadId,
            linkedRepoIds,
            repoGroupId,
            installDependencies,
            providerAccountId,
            computerId,
            ...(credentials.entityKind === "session" && entityId
              ? { fromSessionId: entityId }
              : {}),
          },
        );

        return toolJsonResult({
          sessionId: created.sessionId,
          numId: created.numId,
          repo: repoRefLabel(repo),
          path: entityHref(
            "session",
            {
              owner: repo.owner,
              name: repo.name,
              rootDirectory: repo.rootDirectory ?? undefined,
            },
            created.numId,
          ),
          linkedRepos: created.linkedRepos,
          status: "created",
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "create_project",
      description:
        "Start a project in a repo you can access for multi-part work. Its coordinator reads the brief, plans the work, splits it into sessions and runs them. Manager Ave is notified when the coordinator finishes a turn. Talk to the coordinator afterwards with send_agent_message (kind \"project\").",
      mutating: true,
      input: {
        repoName: z
          .string()
          .describe(
            'Repo for the project (e.g. "eva" or "vvedantb/eva"). Resolved against your connected repos.',
          ),
        app: z.string().optional().describe(APP_PARAM_DESCRIPTION),
        brief: z
          .string()
          .describe(
            "The full brief for the coordinator: goal, every item to build, constraints and what done means. The coordinator starts with none of this conversation. A title is generated from it.",
          ),
        baseBranch: z
          .string()
          .optional()
          .describe(
            "Branch to base work off of. If omitted, uses the repo's default base branch.",
          ),
      },
      handler: async ({ repoName, app, brief, baseBranch }) => {
        const threadId = await resolveWatchThreadId();
        if (typeof threadId !== "string") return threadId;
        const { userId } = await mcpGetContext(ctx, clerkUserId);
        const matched = matchRepoByName(
          await mcpListUserRepos(ctx, userId),
          repoName,
          app,
        );
        if ("content" in matched) return matched;
        const { repo } = matched;
        const projectId = await mcpCallAsUser(
          ctx,
          clerkUserId,
          {
            type: "mutation",
            path: "_projects/mutations:create",
            args: {
              repoId: repo.id,
              rawInput: brief,
              run: true,
              ...(baseBranch !== undefined ? { baseBranch } : {}),
            },
          },
          z.string(),
        );
        await ctx.runAction(internal.mcp.nodeActions.watchCreatedWork, {
          clerkUserId,
          kind: "project",
          id: projectId,
          aveThreadId: threadId,
        });
        const numId = await ctx.runQuery(
          internal.mcp.projectQueries.projectNumId,
          { projectId },
        );
        return toolJsonResult({
          projectId,
          numId,
          repo: repoRefLabel(repo),
          path:
            numId === null
              ? undefined
              : entityHref(
                  "project",
                  {
                    owner: repo.owner,
                    name: repo.name,
                    rootDirectory: repo.rootDirectory ?? undefined,
                  },
                  numId,
                ),
          status: "created",
        });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "watch_agent",
      description:
        "Subscribe to an agent so Manager Ave is woken once, when it next finishes its work; the watch then clears. launch_session, send_agent_message, and creating sessions in other repos already do this for you — use this for agents you did not start. From any other MCP client this registers against your Manager Ave chat, not the client (which cannot be woken). For a project, you are woken when its sandbox chat finishes a turn, not when a build finishes.",
      mutating: true,
      input: {
        kind: agentKindArg,
        id: agentIdArg,
      },
      handler: async ({ kind, id }) => {
        const threadId = await resolveWatchThreadId();
        if (typeof threadId !== "string") return threadId;
        await mcpGetContext(ctx, clerkUserId);
        await ctx.runAction(internal.mcp.nodeActions.orchestratorSetWatch, {
          clerkUserId,
          kind,
          id,
          aveThreadId: threadId,
        });
        return toolJsonResult({ kind, id, watched: true });
      },
    }),
  );

  tools.push(
    defineTool({
      name: "unwatch_agent",
      description: "Stop being woken when this agent finishes.",
      mutating: true,
      input: {
        kind: agentKindArg,
        id: agentIdArg,
      },
      handler: async ({ kind, id }) => {
        await mcpGetContext(ctx, clerkUserId);
        await ctx.runAction(internal.mcp.nodeActions.orchestratorSetWatch, {
          clerkUserId,
          kind,
          id,
          aveThreadId: undefined,
        });
        return toolJsonResult({ kind, id, watched: false });
      },
    }),
  );

  return tools;
}

export function orchestratorTools(
  credentials: McpCredentials,
  ctx: ActionCtx,
): EvaTool[] {
  const tools: EvaTool[] = [];
  const { clerkUserId, aveThreadId } = fleetHelpers(credentials, ctx);

  tools.push(
    defineTool({
      name: "send_agent_message",
      description: `Send a chat message to another agent as yourself. If the agent is mid-turn the message is queued and runs when the current turn finishes; if it is idle a new turn starts immediately. Returns which of the two happened.

The message is marked as sent via MCP. When Manager Ave sends it, the agent is registered so Ave is notified when it finishes; other callers use watch_agent.`,
      mutating: true,
      input: {
        kind: agentKindArg,
        id: agentIdArg,
        message: z.string().describe("The message to send to the agent."),
        model: modelArg,
      },
      handler: async ({ kind, id, message, model }) => {
        await mcpGetContext(ctx, clerkUserId);
        const result = await ctx.runAction(
          internal.mcp.nodeActions.orchestratorSendMessage,
          {
            clerkUserId,
            kind,
            id,
            message,
            model,
            aveThreadId,
            sentViaOrchestrator: true,
            systemSender: await mcpCallerSender(ctx, credentials),
          },
        );
        return toolJsonResult({ kind, id, ...result });
      },
    }),
  );

  return tools;
}
