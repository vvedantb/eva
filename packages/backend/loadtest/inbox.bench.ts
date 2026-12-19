import { test, expect } from "bun:test";
import { convexTest } from "convex-test";
import { percentiles } from "@eva/shared/performanceMetrics";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../tests/_helpers/convexModules";

test("Inbox with 500 reads across five repositories", async () => {
  const t = convexTest(schema, modules);
  const subject = "inbox-benchmark";
  const user = t.withIdentity({ subject });
  await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: subject });
    for (let repo = 0; repo < 5; repo++) {
      const repoId = await db.insert("githubRepos", { owner: "bench", name: "repo" + repo, connectedBy: userId, installationId: 1 });
      for (let j = 0; j < 100; j++) {
        const at = j * 5 + repo + 1;
        const parentId = await db.insert("sessions", {
          repoId, userId, title: "Task " + at, status: "closed", workStatus: "done", createdAt: 1, updatedAt: at, createdBy: userId,
          lastTurnFinishedAt: at, deletedAt: at % 7 === 0 ? at : undefined,
        });
        if (j === 0) {
          await db.insert("notifications", {
            repoId, userId, type: "task_complete", title: "Complete",
            chatTarget: String(parentId), read: false, createdAt: at,
          });
        }
        await db.insert("chatReads", { parentId, userId, repoId, lastReadAt: at % 3 === 0 ? at : 0, inboxRank: -at });
      }
    }
  });
  async function measure(section?: "chats" | "alerts") {
    const samples: number[] = [];
    for (let i = 0; i < 8; i++) {
      const start = performance.now();
      const rows = await user.query(api.inbox.list, { section });
      if (i) samples.push(performance.now() - start);
      if (section === "alerts") {
        expect(rows).toHaveLength(5);
        expect(rows.every(row => row.notificationId !== undefined)).toBe(true);
      } else {
        expect(rows).toHaveLength(section === "chats" ? 50 : 55);
        expect(rows[0]?.title).toBe("Task 500");
      }
    }
    console.log("Inbox benchmark", section ?? "combined", percentiles(samples));
    expect(Math.max(...samples)).toBeLessThanOrEqual(500);
  }
  await measure();
  await measure("chats");
  await measure("alerts");
}, 60000);
