import { describe, expect, test } from "bun:test";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import {
  LAST_SEEN_MIN_INTERVAL_MS,
  mergeLastSeen,
  shouldWriteLastSeenAt,
} from "../convex/_users/lastSeen";

test("only team members can load live activity and profile reads stay independent", async () => {
  const t = convexTest(schema, modules);
  const { teamId, userId } = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: "member", lastSeenAt: 1 });
    await db.insert("users", { clerkId: "outsider" });
    const teamId = await db.insert("teams", { name: "Sample", createdAt: 1, createdBy: userId });
    await db.insert("teamMembers", { userId, teamId, role: "owner", joinedAt: 1 });
    await db.insert("userPresence", { userId, lastSeenAt: 2, lastSeenPath: "/team" });
    return { teamId, userId };
  });
  const member = t.withIdentity({ subject: "member" });
  const outside = t.withIdentity({ subject: "outsider" });
  expect(await outside.query(api.teamMembers.activity, { teamId })).toEqual([]);
  expect(await outside.query(api.teamMembers.list, { teamId })).toEqual([]);
  expect(await member.query(api.teamMembers.activity, { teamId })).toEqual([{ userId, lastSeenAt: 2, lastSeenPath: "/team" }]);
  expect((await member.query(api.teamMembers.list, { teamId }))[0]?.user?.lastSeenAt).toBe(1);
});

describe("mergeLastSeen", () => {
  test("presence row wins per field, leftover user fills the rest", () => {
    expect(
      mergeLastSeen(
        { lastSeenAt: 20 },
        { lastSeenAt: 10, lastSeenPath: "/old" },
      ),
    ).toEqual({ lastSeenAt: 20, lastSeenPath: "/old" });
  });

  test("no presence row uses the leftover user fields", () => {
    expect(
      mergeLastSeen(null, { lastSeenAt: 10, lastSeenPath: "/a" }),
    ).toEqual({ lastSeenAt: 10, lastSeenPath: "/a" });
  });
});

describe("shouldWriteLastSeenAt", () => {
  test("writes when missing or older than the interval", () => {
    expect(shouldWriteLastSeenAt(undefined, 1000)).toBe(true);
    expect(shouldWriteLastSeenAt(1, 1 + LAST_SEEN_MIN_INTERVAL_MS)).toBe(
      false,
    );
    expect(shouldWriteLastSeenAt(1, 2 + LAST_SEEN_MIN_INTERVAL_MS)).toBe(
      true,
    );
  });
});
