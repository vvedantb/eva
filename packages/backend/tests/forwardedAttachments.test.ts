import { convexTest } from "convex-test";
import { toolJsonResult } from "@vvedantb/server";
import { expect, test } from "bun:test";
import type { Id } from "../convex/_generated/dataModel";
import { withForwardedAttachments } from "../convex/mcp/attachmentTools";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

async function sendOnThenFail(failsAfterSave: boolean) {
  const t = convexTest(schema, modules);
  const refs = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|files" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await ctx.db.insert("sessions", {
      repoId,
      userId,
      title: "Source",
      status: "active",
    });
    const chatId = await ctx.db.insert("sessionChats", { sessionId, repoId, userId });
    const messageId = await ctx.db.insert("messages", {
      parentId: chatId,
      role: "user",
      content: "see file",
      timestamp: 1,
      userId,
      attachmentStorageIds: [await ctx.storage.store(new Blob(["notes"]))],
    });
    return { userId, messageId };
  });
  let copies: Id<"_storage">[] = [];
  await t.run(async (ctx) => {
    await expect(
      withForwardedAttachments(
        ctx,
        refs.userId,
        [[{ messageId: refs.messageId, index: 0 }]],
        async ([files = []], onSaved) => {
          copies = files;
          if (failsAfterSave) onSaved();
          if (files.length > 0) throw new Error("the next step failed");
          return toolJsonResult({});
        },
      ),
    ).rejects.toThrow("the next step failed");
  });
  expect(copies).toHaveLength(1);
  return await t.run((ctx) =>
    Promise.all(copies.map(async (id) => (await ctx.storage.get(id)) !== null)),
  );
}

test("files that a saved session or message holds survive a later failure", async () => {
  expect(await sendOnThenFail(true)).toEqual([true]);
});

test("files that nothing holds are deleted when the call fails", async () => {
  expect(await sendOnThenFail(false)).toEqual([false]);
});
