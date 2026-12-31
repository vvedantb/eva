import { convexTest } from "convex-test";
import { expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const CLERK_ID = "clerk|list-mentions";

test(
  "mentions page newest first, behind 100 newer notifications of other types",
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

    const page = (cursor: string | null) =>
      t
        .withIdentity({ subject: CLERK_ID })
        .query(api.notifications.listMentions, {
          paginationOpts: { numItems: 5, cursor },
        });
    const titles = (rows: { title: string }[]) => rows.map((n) => n.title);

    const first = await page(null);
    expect(titles(first.page)).toEqual(
      [9, 8, 7, 6, 5].map((i) => `Mention ${i}`),
    );
    expect(first.isDone).toBe(false);

    const second = await page(first.continueCursor);
    expect(titles(second.page)).toEqual(
      [4, 3, 2, 1].map((i) => `Mention ${i}`),
    );
    expect(second.isDone).toBe(true);
  },
  30_000,
);
