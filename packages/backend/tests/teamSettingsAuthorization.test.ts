import { convexTest } from "convex-test";
import presenceTest from "@convex-dev/presence/test";
import type { SandboxIdlePauseMode } from "@eva/shared";
import { describe, expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { getUserPresenceRow, LAST_SEEN_MIN_INTERVAL_MS } from "../convex/_users/lastSeen";
import { firstPresentUserInRoom } from "../convex/presence";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;

async function fixture() {
  const t = convexTest(schema, modules);
  presenceTest.register(t);
  const ids = await t.run(async (ctx) => {
    const ann = await ctx.db.insert("users", {
      clerkId: "clerk|ann",
      email: "ann@a.example",
      firstName: "Ann",
    });
    const ben = await ctx.db.insert("users", {
      clerkId: "clerk|ben",
      email: "ben@a.example",
      firstName: "Ben",
    });
    const zed = await ctx.db.insert("users", {
      clerkId: "clerk|zed",
      email: "zed@z.example",
      firstName: "Zed",
      isAdmin: true,
    });
    const teamA = await ctx.db.insert("teams", {
      name: "A",
      createdBy: ann,
      createdAt: 0,
    });
    const teamZ = await ctx.db.insert("teams", {
      name: "Z",
      createdBy: zed,
      createdAt: 0,
    });
    await ctx.db.insert("teamMembers", {
      teamId: teamA,
      userId: ann,
      role: "owner",
      joinedAt: 0,
    });
    await ctx.db.insert("teamMembers", {
      teamId: teamA,
      userId: ben,
      role: "member",
      joinedAt: 0,
    });
    await ctx.db.insert("teamMembers", {
      teamId: teamZ,
      userId: zed,
      role: "owner",
      joinedAt: 0,
    });
    const repoA = await ctx.db.insert("githubRepos", {
      owner: "a",
      name: "app",
      installationId: 1,
      connectedBy: zed,
      teamId: teamA,
    });
    const repoZ = await ctx.db.insert("githubRepos", {
      owner: "z",
      name: "app",
      installationId: 2,
      connectedBy: zed,
      teamId: teamZ,
    });
    const now = Date.now();
    const docZ = await ctx.db.insert("docs", {
      repoId: repoZ,
      title: "Z plan",
      content: "",
      createdAt: now,
      updatedAt: now,
    });
    return { ann, ben, zed, teamA, repoA, repoZ, docZ };
  });
  return {
    t,
    ...ids,
    asAnn: t.withIdentity({ subject: "clerk|ann" }),
    asBen: t.withIdentity({ subject: "clerk|ben" }),
    asZed: t.withIdentity({ subject: "clerk|zed" }),
  };
}

describe("team owners", () => {
  test(
    "the last owner cannot be demoted; a second owner can be",
    async () => {
      const f = await fixture();
      await expect(
        f.asAnn.mutation(api.teamMembers.updateRole, {
          teamId: f.teamA,
          userId: f.ann,
          role: "member",
        }),
      ).rejects.toThrow("last owner");
      await f.asAnn.mutation(api.teamMembers.updateRole, {
        teamId: f.teamA,
        userId: f.ben,
        role: "owner",
      });
      await f.asAnn.mutation(api.teamMembers.updateRole, {
        teamId: f.teamA,
        userId: f.ann,
        role: "member",
      });
      await expect(
        f.asBen.mutation(api.teamMembers.remove, {
          teamId: f.teamA,
          userId: f.ben,
        }),
      ).rejects.toThrow("last owner");
    },
    TIMEOUT_MS,
  );
});

describe("directory privacy", () => {
  test(
    "listForRepo shows emails to team members, names only to the connector",
    async () => {
      const f = await fixture();
      const forBen = await f.asBen.query(api.teamMembers.listForRepo, {
        repoId: f.repoA,
      });
      expect(forBen.map((m) => m.email).sort()).toEqual([
        "ann@a.example",
        "ben@a.example",
      ]);
      const forZed = await f.asZed.query(api.teamMembers.listForRepo, {
        repoId: f.repoA,
      });
      expect(forZed).toHaveLength(2);
      expect(forZed.every((m) => m.email === undefined)).toBe(true);
    },
    TIMEOUT_MS,
  );

  test(
    "users.get keeps names for everyone; email and path only for teammates",
    async () => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        await ctx.db.insert("userPresence", {
          userId: f.ann,
          lastSeenPath: "/a/app/sessions/1",
        });
      });
      const forBen = await f.asBen.query(api.users.get, { id: f.ann });
      expect(forBen).toMatchObject({
        firstName: "Ann",
        email: "ann@a.example",
        lastSeenPath: "/a/app/sessions/1",
      });
      const forZed = await f.asZed.query(api.users.get, { id: f.ann });
      expect(forZed?.firstName).toBe("Ann");
      expect(forZed?.email).toBeUndefined();
      expect(forZed?.lastSeenPath).toBeUndefined();
      const self = await f.asZed.query(api.users.get, { id: f.zed });
      expect(self?.email).toBe("zed@z.example");
    },
    TIMEOUT_MS,
  );
});

describe("app-wide sandbox settings", () => {
  test(
    "only an app admin changes auto-stop and idle pause; anyone can read",
    async () => {
      const f = await fixture();
      const autoStop = { enabled: true, time: "03:00", timeZone: "UTC" };
      const idlePause: {
        mode: SandboxIdlePauseMode;
        afterAgentMinutes: number;
        afterInteractionMinutes: number;
      } = {
        mode: "on",
        afterAgentMinutes: 5,
        afterInteractionMinutes: 5,
      };
      await expect(
        f.asAnn.mutation(
          api.sandboxAutoStop.setSandboxAutoStopSettings,
          autoStop,
        ),
      ).rejects.toThrow("app admins");
      await expect(
        f.asAnn.mutation(
          api.sandboxIdlePause.setSandboxIdlePauseSettings,
          idlePause,
        ),
      ).rejects.toThrow("app admins");
      await f.asZed.mutation(
        api.sandboxAutoStop.setSandboxAutoStopSettings,
        autoStop,
      );
      await f.asZed.mutation(
        api.sandboxIdlePause.setSandboxIdlePauseSettings,
        idlePause,
      );
      expect(
        await f.asAnn.query(api.sandboxAutoStop.getSandboxAutoStopSettings),
      ).toEqual(autoStop);
    },
    TIMEOUT_MS,
  );
});

describe("presence", () => {
  test("retired rooms are silent and sandbox beacons still disconnect without a member list", async () => {
    const f = await fixture();
    const heartbeat = (roomId: string, userId = f.ben) =>
      f.asBen.mutation(api.presence.heartbeat, { userId, roomId, interval: 10_000, sessionId: roomId });
    const present = (roomId: string) => f.t.run(ctx => firstPresentUserInRoom(ctx, roomId));
    expect(await heartbeat("platform")).toEqual({ roomToken: "", sessionToken: "" });
    expect(await present("platform")).toBeNull();
    const room = "sandbox:foo";
    await expect(heartbeat(room, f.ann)).rejects.toThrow("another user");
    const beacon = await heartbeat(room);
    expect(beacon.roomToken).toBe("");
    expect(await present(room)).toBe(f.ben);
    await f.asBen.mutation(api.presence.disconnect, { sessionToken: beacon.sessionToken });
    expect(await present(room)).toBeNull();
  }, TIMEOUT_MS);

  test("a typing room still exposes live updates to authenticated subscribers", async () => {
    const f = await fixture();
    const roomId = "typing:chat:test";
    const { roomToken, sessionToken } = await f.asBen.mutation(api.presence.heartbeat, {
      userId: f.ben, roomId, interval: 10_000, sessionId: "chat",
    });
    await f.asBen.mutation(api.presence.updateTyping, { roomId, isTyping: true });
    expect(await f.asAnn.query(api.presence.list, { roomToken })).toMatchObject([
      { userId: f.ben, online: true, data: { isTyping: true } },
    ]);
    await expect(f.t.query(api.presence.list, { roomToken })).rejects.toThrow();
    await f.asBen.mutation(api.presence.disconnect, { sessionToken });
  }, TIMEOUT_MS);
  test(
    "visits record the current path once and keep the same last-seen deadline across navigation",
    async () => {
      const f = await fixture();
      const read = () => f.t.run(ctx => getUserPresenceRow(ctx.db, f.ben));
      const first = await f.asBen.mutation(api.presence.visit, { path: "/a/app" });
      expect(first).toBe(LAST_SEEN_MIN_INTERVAL_MS + 1);
      const initial = await read();
      if (!initial) throw new Error("First visit did not create a presence row");
      expect(initial.lastSeenAt).toBeNumber();
      const next = await f.asBen.mutation(api.presence.visit, { path: "/a/app/docs" });
      expect(next).toBeGreaterThan(0);
      expect(next).toBeLessThanOrEqual(first);
      expect(await read()).toEqual({ ...initial, lastSeenPath: "/a/app/docs" });
      await f.t.run(ctx => ctx.db.patch(initial._id, { lastSeenAt: 0 }));
      expect(await f.asBen.mutation(api.presence.visit, {})).toBe(first);
      const fresh = await read();
      expect(fresh?.lastSeenPath).toBe("/a/app/docs");
      expect(fresh?.lastSeenAt).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );
  test(
    "visits accept app paths and refuse anything a follower could be sent off-app by",
    async () => {
      const f = await fixture();
      await f.asBen.mutation(api.presence.visit, {
        path: "/a/app/docs/3",
      });
      for (const path of [
        "//evil.example",
        "https://evil.example",
        "/\\evil.example",
        "javascript:alert(1)",
        "/a\nb",
      ]) {
        await expect(
          f.asBen.mutation(api.presence.visit, { path }),
          path,
        ).rejects.toThrow("Invalid path");
      }
    },
    TIMEOUT_MS,
  );
});
