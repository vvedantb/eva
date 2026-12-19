import { v } from "convex/values";
import { authMutation, getRepoWithAccess } from "../functions";
import { normalizeAIModel } from "../validators";
import { createSession } from "../_sessions/mutations";
import { sessionRecordTaskId } from "../_sessions/owner";
import { createFormTask, newTaskFields } from "./mutations";
import { activateDraftTask, deleteDraftRow, getOwnDraft } from "./drafts";
import { taskSubmissionValidator } from "./execution";

/**
 * The New dialog's one submit, web and phone. "Run now" without a project
 * starts a session, the prompt as its first message, and its task record
 * keeps the priority and labels. A project's run, "Save to board" and
 * "Schedule" make a task (from the loaded draft when `draftId` is set).
 * A session's draft is deleted once the session starts. `session` is set
 * when a session started, so the app can open its chat.
 */
export const submitNewWork = authMutation({
  args: {
    ...newTaskFields,
    prompt: v.string(),
    draftId: v.optional(v.id("agentTasks")),
    linkedRepoIds: v.optional(v.array(v.id("githubRepos"))),
    repoGroupId: v.optional(v.id("repoGroups")),
    installDependencies: v.optional(v.boolean()),
    stackOnPrNumber: v.optional(v.number()),
    submit: taskSubmissionValidator,
  },
  returns: v.object({
    taskId: v.id("agentTasks"),
    session: v.union(
      v.object({ id: v.id("sessions"), numId: v.number() }),
      v.null(),
    ),
  }),
  handler: async (
    ctx,
    {
      prompt: rawPrompt,
      draftId,
      submit,
      repoGroupId,
      installDependencies,
      stackOnPrNumber,
      ...fields
    },
  ) => {
    const prompt = rawPrompt.trim();
    if (!prompt) throw new Error("Write a prompt first");
    const draft = draftId === undefined ? null : await getOwnDraft(ctx, draftId);
    const projectId = draft ? draft.projectId : fields.projectId;

    if (submit.kind === "run" && projectId === undefined) {
      const repo = await getRepoWithAccess(ctx.db, fields.repoId, ctx.userId);
      const { sessionId, numId } = await createSession(ctx, {
        ...fields,
        model: fields.model ?? normalizeAIModel(repo.defaultModel),
        message: prompt,
        repoGroupId,
        installDependencies,
        stackOnPrNumber,
      });
      if (draft) await deleteDraftRow(ctx, draft._id);
      const session = await ctx.db.get(sessionId);
      const taskId = session ? sessionRecordTaskId(session) : undefined;
      if (taskId === undefined) throw new Error("Session was not created");
      return { taskId, session: { id: sessionId, numId } };
    }

    if (draft) {
      await activateDraftTask(
        ctx,
        draft,
        { ...fields, description: prompt },
        submit,
      );
      return { taskId: draft._id, session: null };
    }
    const taskId = await createFormTask(
      ctx,
      { ...fields, description: prompt },
      submit,
    );
    return { taskId, session: null };
  },
});
