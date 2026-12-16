import { convexTest } from "convex-test";
import prosemirrorSync from "@convex-dev/prosemirror-sync/test";
import { expect, test } from "bun:test";
import { api, components } from "../convex/_generated/api";
import schema from "../convex/schema";
import { markdownToDocJson } from "../convex/_docEditor/markdown";
import { modules } from "./_helpers/convexModules";

const OWNER = "clerk|doc-update";

test("docs.update with content replaces the editor's sync document", async () => {
  const t = convexTest(schema, modules);
  prosemirrorSync.register(t);
  const { repoId } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: OWNER });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    return { repoId };
  });
  const owner = t.withIdentity({ subject: OWNER });
  const docId = await owner.mutation(api.docs.create, {
    repoId,
    title: "Spec",
    content: "Old body",
  });

  await owner.mutation(api.docs.update, { id: docId, content: "New body" });

  const snapshot = await t.query(components.prosemirrorSync.lib.getSnapshot, {
    id: docId,
  });
  expect(snapshot.content).not.toBeNull();
  expect(snapshot.content).toBe(
    JSON.stringify(markdownToDocJson("New body")),
  );
  const doc = await t.run((ctx) => ctx.db.get(docId));
  expect(doc?.content).toBe("New body");
  expect(doc?.contentUpdatedAt).toBeDefined();
});
