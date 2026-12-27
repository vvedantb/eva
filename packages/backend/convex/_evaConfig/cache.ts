import { v } from "convex/values";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import { internalMutation, internalQuery } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import {
  appSnapshotCommands,
  findEvaApp,
  parseEvaConfig,
  parseEvaMcpSummary,
  type EvaMcpServerSummary,
} from "./config";
import { findSiblingsOf } from "../_githubRepos/helpers";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";

function nonEmpty(commands: string[]): string[] | undefined {
  return commands.length > 0 ? commands : undefined;
}

export const getSyncTarget = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.union(
    v.object({
      owner: v.string(),
      name: v.string(),
      installationId: v.number(),
      ref: v.string(),
      rootDirectory: v.optional(v.string()),
      hasEvaConfig: v.boolean(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    if (!repo) return null;
    if (repo.connected === false) {
      const siblings = await findSiblingsOf(ctx.db, repo);
      if (siblings.every((row) => row.connected === false)) return null;
    }
    return {
      owner: repo.owner,
      name: repo.name,
      installationId: repo.installationId,
      ref: repo.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH,
      rootDirectory: repo.rootDirectory,
      hasEvaConfig: repo.evaConfig !== undefined,
    };
  },
});

export const applyEvaConfig = internalMutation({
  args: {
    owner: v.string(),
    name: v.string(),
    ref: v.string(),
    readAt: v.number(),
    configText: v.union(v.string(), v.null()),
    mcpText: v.union(v.string(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const siblings = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("githubRepos")
        .withIndex("by_owner_and_name", (q) =>
          q.eq("owner", args.owner).eq("name", args.name),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    if (siblings.some((row) => (row.evaConfigReadAt ?? 0) > args.readAt)) {
      return null;
    }
    const { readAt: evaConfigReadAt } = args;

    if (args.configText === null) {
      for (const row of siblings) {
        await ctx.db.patch(row._id, { evaConfig: undefined, evaConfigReadAt });
      }
      return null;
    }

    const errors: string[] = [];
    let mcpServers: EvaMcpServerSummary[] = [];
    if (args.mcpText !== null) {
      const mcp = parseEvaMcpSummary(args.mcpText);
      if (mcp.ok) mcpServers = mcp.value;
      else errors.push(mcp.error);
    }

    const parsed = parseEvaConfig(args.configText);
    if (!parsed.ok) errors.push(parsed.error);
    const evaConfig: NonNullable<Doc<"githubRepos">["evaConfig"]> = {
      ref: args.ref,
      syncedAt: Date.now(),
      ...(errors.length > 0 ? { error: errors.join("\n") } : {}),
      mcpServers,
    };

    for (const row of siblings) {
      const app = parsed.ok
        ? findEvaApp(parsed.value, row.rootDirectory)
        : null;
      if (!parsed.ok) {
        await ctx.db.patch(row._id, { evaConfig, evaConfigReadAt });
        continue;
      }
      if (!app) {
        await ctx.db.patch(row._id, {
          evaConfig: { ...evaConfig, appListed: false },
          evaConfigReadAt,
        });
        continue;
      }
      const snapshot = appSnapshotCommands(parsed.value, app);
      await ctx.db.patch(row._id, {
        evaConfig,
        evaConfigReadAt,
        startupCommands: nonEmpty(app.startup),
        backgroundCommands: nonEmpty(app.background),
        stopCommands: nonEmpty(app.stop),
        computerCommands: { build: snapshot.build, seed: snapshot.computerSeed ?? [] },
        devCommand: app.dev?.command,
        devPort: app.dev?.port,
      });
      const snapshotConfigs = await readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("repoSnapshots")
          .withIndex("by_repo", (q) => q.eq("repoId", row._id))
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      );
      for (const config of snapshotConfigs) {
        await ctx.db.patch(config._id, {
          buildCommands: nonEmpty(snapshot.build),
          seedCommands: nonEmpty(snapshot.seed),
          updatedAt: Date.now(),
        });
      }
    }
    return null;
  },
});
