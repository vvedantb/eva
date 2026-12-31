import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

async function fixture(workStatus: "in_progress" | "draft" = "in_progress") {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ({ db }) => {
    const user = (fullName: string) =>
      db.insert("users", {
        clerkId: fullName,
        fullName,
        email: `${fullName.split(" ")[0].toLowerCase()}@example.com`,
        notificationPrefs: { email: false, push: false },
      });
    const zuzanna = await user("Zuzanna Moody");
    const matthew = await user("Matthew Wright");
    const kezia = await user("Kezia Badhan");
    await user("Matthew Outsider");
    const teamId = await db.insert("teams", {
      name: "Team",
      createdBy: zuzanna,
      createdAt: 1,
    });
    for (const userId of [zuzanna, matthew, kezia]) {
      await db.insert("teamMembers", {
        teamId,
        userId,
        role: "member",
        joinedAt: 1,
      });
    }
    const repoId = await db.insert("githubRepos", {
      owner: "acme",
      name: "web",
      installationId: 1,
      connectedBy: zuzanna,
      teamId,
    });
    const sessionId = await insertStandaloneSession(db, {
      repoId,
      userId: zuzanna,
      title: "Review",
      status: "closed",
      workStatus,
      numId: 580,
    });
    return { zuzanna, matthew, kezia, sessionId };
  });
  const notify = (people: string[]) =>
    t.mutation(internal.mcp.agentInteractionQueries.notifyTeammatesFromAgent, {
      requesterId: ids.zuzanna,
      people,
      title: "review the rate fix",
      chat: { kind: "session", id: ids.sessionId },
    });
  const sent = () => t.run(({ db }) => db.query("notifications").collect());
  return { ...ids, notify, sent };
}

test("a short name reaches the teammate as an urgent mention that opens the chat", async () => {
  const { notify, sent, zuzanna, matthew, kezia, sessionId } = await fixture();
  expect(await notify(["Matt", "@Kezia"])).toEqual({
    ok: true,
    notified: ["Matthew Wright", "Kezia Badhan"],
  });
  const rows = await sent();
  expect(rows.map((row) => row.userId).sort()).toEqual([matthew, kezia].sort());
  expect(rows[0]).toMatchObject({
    type: "mention",
    urgency: "high",
    read: false,
    chatTarget: sessionId,
    askedBy: zuzanna,
    href: "/acme/web/sessions/580",
    title: "Zuzanna Moody asks via Eva: review the rate fix",
  });
});

test("one unknown name notifies nobody and lists the teammates", async () => {
  const { notify, sent } = await fixture();
  const result = await notify(["Matt", "Kezia Jack"]);
  expect(result).toMatchObject({ ok: false });
  expect(JSON.stringify(result)).toContain("Kezia Badhan (kezia@example.com)");
  expect(await sent()).toEqual([]);
});

test("a draft, which teammates cannot open, notifies nobody", async () => {
  const { notify, sent } = await fixture("draft");
  expect(await notify(["Matt"])).toMatchObject({ ok: false });
  expect(await sent()).toEqual([]);
});
