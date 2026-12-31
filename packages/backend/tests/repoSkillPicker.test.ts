import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

test("the / menu gets available skills only, with whole descriptions, and only with repo access", async () => {
  const t = convexTest(schema, modules);
  const longDescription = `${"padding ".repeat(60)}lastword`;
  const repoId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "member" });
    await ctx.db.insert("users", { clerkId: "stranger" });
    const id = await ctx.db.insert("githubRepos", {
      owner: "o",
      name: "r",
      installationId: 1,
      connectedBy: userId,
    });
    const skill = { repoId: id, createdAt: 1 };
    await ctx.db.insert("repoSkills", {
      ...skill,
      title: "zeta",
      description: longDescription,
      available: true,
    });
    await ctx.db.insert("repoSkills", {
      ...skill,
      title: "alpha",
      prompt: "old prompt",
      available: true,
    });
    await ctx.db.insert("repoSkills", { ...skill, title: "gone", available: false });
    await ctx.db.insert("repoSkills", { ...skill, title: "never synced" });
    return id;
  });
  const picker = (subject: string) =>
    t.withIdentity({ subject }).query(api.repoSkills.listForPicker, { repoId });

  expect((await picker("member")).map((s) => [s.title, s.description])).toEqual([
    ["alpha", "old prompt"],
    ["zeta", longDescription],
  ]);
  expect(await picker("stranger")).toEqual([]);
});
