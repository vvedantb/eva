import { beforeAll, expect, test } from "bun:test";
import { convexTest } from "convex-test";
import fc from "fast-check";
import schema from "../../convex/schema";
import type { Id } from "../../convex/_generated/dataModel";
import { isSameTeamSibling } from "../../convex/_githubRepos/helpers";
import { modules } from "../_helpers/convexModules";

let teams: Id<"teams">[] = [];
let users: Id<"users">[] = [];

beforeAll(async () => {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userIds = [
      await ctx.db.insert("users", { clerkId: "clerk|a" }),
      await ctx.db.insert("users", { clerkId: "clerk|b" }),
      await ctx.db.insert("users", { clerkId: "clerk|c" }),
    ];
    const teamIds = [];
    for (const [index, createdBy] of userIds.entries()) {
      teamIds.push(await ctx.db.insert("teams", { name: `team ${index}`, createdBy, createdAt: 0 }));
    }
    return { userIds, teamIds };
  });
  teams = ids.teamIds;
  users = ids.userIds;
});

function scopeArb() {
  return fc.record({
    teamId: fc.option(fc.constantFrom(...teams), { nil: undefined }),
    connectedBy: fc.option(fc.constantFrom(...users), { nil: undefined }),
  });
}

test("57bef3e5c: repo siblings never cross a team boundary, and the rule is symmetric", () => {
  fc.assert(
    fc.property(scopeArb(), scopeArb(), (a, b) => {
      const same = isSameTeamSibling(a, b);
      expect(isSameTeamSibling(b, a)).toBe(same);
      if (a.teamId !== b.teamId) expect(same).toBe(false);
      if (a.teamId === undefined && b.teamId === undefined && a.connectedBy !== b.connectedBy) {
        expect(same).toBe(false);
      }
      if (a.teamId === undefined && a.connectedBy === undefined) expect(same).toBe(false);
    }),
  );
});
