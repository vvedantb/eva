import { v } from "convex/values";
import { authMutation, getRepoWithAccess } from "../functions";
import { normalizeAIModel } from "../validators";
import { computerChoiceValidator } from "../_validators/tableFields";
import { createSession } from "../_sessions/mutations";
import { createFormTask, newTaskFields } from "./mutations";
import { activateDraftTask, deleteDraftRow, getOwnDraft } from "./drafts";
import { taskSubmissionValidator } from "./execution";

/**
 * The New dialog's one submit, web and phone. "Run now" without a project
 * starts a session, the prompt as its first message. A project's run, "Save
 * for later" and "Schedule" file the work (from the loaded Draft when
 * `draftId` is set). A Draft is deleted once its session starts. `session`
 * is set when a session started, so the app can open its chat.
 */
export const submitNewWork = authMutation({
  args: {
    ...newTaskFields,
    prompt: v.string(),
    draftId: v.optional(v.id("sessions")),
    linkedRepoIds: v.optional(v.array(v.id("githubRepos"))),
    repoGroupId: v.optional(v.id("repoGroups")),
    installDependencies: v.optional(v.boolean()),
    stackOnPrNumber: v.optional(v.number()),
    computerId: v.optional(computerChoiceValidator),
    ownFolder: v.optional(v.string()),
    submit: taskSubmissionValidator,
  },
  returns: v.object({
    sessionId: v.id("sessions"),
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
      computerId,
      ownFolder,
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
        computerId,
        ownFolder,
      });
      if (draft) await deleteDraftRow(ctx, draft._id);
      return { sessionId, session: { id: sessionId, numId } };
    }

    if (computerId !== undefined) {
      throw new Error("Only a chat that runs now can use your computer");
    }
    if (draft) {
      await activateDraftTask(
        ctx,
        draft,
        { ...fields, description: prompt },
        submit,
      );
      return { sessionId: draft._id, session: null };
    }
    const sessionId = await createFormTask(
      ctx,
      { ...fields, description: prompt },
      submit,
    );
    return { sessionId, session: null };
  },
});
