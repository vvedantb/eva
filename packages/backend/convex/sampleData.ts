import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { insertWorkSession } from "./_sessions/work";
import { allocateNumId } from "./numId";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

interface SampleChat {
  title: string;
  workStatus: "todo" | "in_progress" | "done";
  daysAgo: number;
  messages: ReadonlyArray<string>;
}

const PROJECT_TITLE = "Faster checkout";

const PROJECT_CHATS: ReadonlyArray<SampleChat> = [
  {
    title: "Show the delivery cost before payment",
    workStatus: "in_progress",
    daysAgo: 1,
    messages: [
      "Show the delivery cost on the basket page. People only see it at the last step now.",
      "The basket page now shows the delivery cost under the subtotal. It updates when the postcode changes.\n\nI changed `BasketSummary.tsx` and reused `quoteDelivery` from the payment step.",
      "Nice. Can it say **free** when the cost is zero?",
      "Done. A cost of zero now shows as **Free**.",
    ],
  },
  { title: "Remember the last address", workStatus: "todo", daysAgo: 1, messages: [] },
];

const OTHER_CHATS: ReadonlyArray<SampleChat> = [
  {
    title: "Fix the search that ignores accents",
    workStatus: "done",
    daysAgo: 6,
    messages: [
      "A search for `creme` does not find `crème`. Please fix it.",
      "The search now ignores accents:\n\n```ts\nconst plain = (text: string) =>\n  text.normalize(\"NFD\").replace(/\\p{M}/gu, \"\");\n```\n\nBoth `creme` and `crème` find the same 4 products.",
    ],
  },
  {
    title: "Why is the product page slow?",
    workStatus: "in_progress",
    daysAgo: 2,
    messages: [
      "The product page takes about 3 seconds to open. Why?",
      "Two things cost the most time:\n\n1. The page loads all reviews at once.\n2. The images have no size limit.\n\nI would load 10 reviews first. Shall I do that?",
    ],
  },
];

/**
 * Fills an empty database with made-up people, repos and chats, so that the app
 * is useful on a computer that has no copy of the real data. `ownerClerkId` is
 * the person who signs in there. A database that has data stays as it is.
 */
export const fill = internalMutation({
  args: { ownerClerkId: v.optional(v.string()) },
  returns: v.boolean(),
  handler: async (ctx, { ownerClerkId }) => {
    if (await ctx.db.query("teams").first()) return false;
    const now = Date.now();
    const owner = await ctx.db.insert("users", {
      clerkId: ownerClerkId ?? "sample_owner",
      fullName: "Sam Sample",
      email: "sam@example.com",
      onboardingCompletedAt: now,
    });
    const teammate = await ctx.db.insert("users", {
      clerkId: "sample_teammate",
      fullName: "Robin Example",
      email: "robin@example.com",
    });
    const teamId = await ctx.db.insert("teams", {
      name: "Example Shop",
      createdBy: owner,
      createdAt: now,
    });
    for (const [userId, role] of [[owner, "owner"], [teammate, "member"]] as const) {
      await ctx.db.insert("teamMembers", { teamId, userId, role, joinedAt: now });
    }
    const shop = await insertRepo(ctx, { name: "shop", teamId, connectedBy: owner });
    await insertRepo(ctx, { name: "help-centre", teamId, connectedBy: owner });
    const projectId = await ctx.db.insert("projects", {
      repoId: shop._id,
      userId: owner,
      title: PROJECT_TITLE,
      rawInput: PROJECT_TITLE,
      members: [owner, teammate],
      projectStartDate: now - 3 * DAY_MS,
      numId: await allocateNumId(ctx.db, shop._id, "projects"),
    });
    for (const chat of PROJECT_CHATS) await insertChat(ctx, shop, owner, chat, projectId);
    for (const chat of OTHER_CHATS) await insertChat(ctx, shop, owner, chat);
    return true;
  },
});

async function insertRepo(
  ctx: MutationCtx,
  repo: { name: string; teamId: Id<"teams">; connectedBy: Id<"users"> },
): Promise<Doc<"githubRepos">> {
  const id = await ctx.db.insert("githubRepos", {
    owner: "example",
    installationId: 0,
    connected: true,
    ...repo,
  });
  const inserted = await ctx.db.get(id);
  if (!inserted) throw new Error("Repo was not created");
  return inserted;
}

async function insertChat(
  ctx: MutationCtx,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
  { title, workStatus, daysAgo, messages }: SampleChat,
  projectId?: Id<"projects">,
): Promise<void> {
  const { _id: sessionId } = await insertWorkSession(ctx, {
    repo,
    createdBy: userId,
    title,
    workStatus,
    projectId,
    origin: "session",
  });
  const chat = await ctx.db
    .query("sessionChats")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .first();
  if (!chat) throw new Error("Chat was not created");
  const startedAt = Date.now() - daysAgo * DAY_MS;
  for (const [index, content] of messages.entries()) {
    const fromPerson = index % 2 === 0;
    const timestamp = startedAt + index * 5 * MINUTE_MS;
    await ctx.db.insert("messages", {
      parentId: chat._id,
      role: fromPerson ? "user" : "assistant",
      content,
      timestamp,
      ...(fromPerson ? { userId } : { finishedAt: timestamp + 4 * MINUTE_MS }),
    });
  }
  const updatedAt = startedAt + messages.length * 5 * MINUTE_MS;
  await ctx.db.patch(sessionId, { createdAt: startedAt, updatedAt });
}
