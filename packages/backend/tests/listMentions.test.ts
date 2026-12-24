import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const CLERK_ID = "clerk|list-mentions";

test(
  "a mention stays listed behind 100 newer notifications of other types",
  async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      const me = await ctx.db.insert("users", { clerkId: CLERK_ID });
      const other = await ctx.db.insert("users", { clerkId: "clerk|other" });
      const notify = (
        userId: Id<"users">,
        type: "mention" | "system",
        title: string,
      ) =>
        ctx.db.insert("notifications", {
          userId,
          type,
          title,
          read: false,
          createdAt: Date.now(),
        });
      for (let i = 1; i <= 9; i++) await notify(me, "mention", `Mention ${i}`);
      await notify(other, "mention", "Not mine");
      for (let i = 0; i < 100; i++) await notify(me, "system", "Noise");
    });

    const mentions = await t
      .withIdentity({ subject: CLERK_ID })
      .query(api.notifications.listMentions, {});

    expect(mentions.map((n) => n.title)).toEqual(
      [9, 8, 7, 6, 5, 4, 3, 2].map((i) => `Mention ${i}`),
    );
  },
  30_000,
);
