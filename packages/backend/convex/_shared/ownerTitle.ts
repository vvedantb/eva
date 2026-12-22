import { v, type Infer } from "convex/values";
import { titleFromPrompt } from "@eva/shared";
import { internal } from "../_generated/api";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { ownedSessionOwnerValidator } from "../_sessions/owner";
import { mirrorProjectIntoCoordinator } from "../_sessions/ownedSession";

type TitledOwner = Infer<typeof ownedSessionOwnerValidator>;

export function initialTitle(
  explicit: string | undefined,
  prompt: string | undefined,
): { title: string; generate: boolean } {
  const given = explicit?.trim();
  if (given) return { title: given, generate: false };
  const title = titleFromPrompt(prompt ?? "");
  if (!title) throw new Error("Describe the work first");
  return { title, generate: true };
}

export async function scheduleGeneratedTitle(
  ctx: MutationCtx,
  owner: TitledOwner,
  prompt: string,
  fallbackTitle: string,
): Promise<void> {
  await ctx.scheduler.runAfter(0, internal.textGen.generateOwnerTitle, {
    owner,
    prompt,
    fallbackTitle,
  });
}

export const applyGeneratedTitle = internalMutation({
  args: {
    owner: ownedSessionOwnerValidator,
    fallbackTitle: v.string(),
    title: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (args.owner.kind === "work") {
      const session = await ctx.db.get(args.owner.sessionId);
      if (!session || session.title !== args.fallbackTitle) return null;
      await ctx.db.patch(session._id, { title: args.title, updatedAt: Date.now() });
      return null;
    }
    const project = await ctx.db.get(args.owner.projectId);
    if (!project || project.title !== args.fallbackTitle) return null;
    await ctx.db.patch(project._id, { title: args.title });
    await mirrorProjectIntoCoordinator(ctx, { ...project, title: args.title });
    return null;
  },
});
