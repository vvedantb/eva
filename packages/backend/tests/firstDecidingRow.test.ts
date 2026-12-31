import { convexTest } from "convex-test";
import type { WithoutSystemFields } from "convex/server";
import { describe, expect, test } from "bun:test";
import { api } from "../convex/_generated/api";
import type { Doc } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const CLERK_ID = "clerk|first-deciding-row";

type Row = Omit<
  WithoutSystemFields<Doc<"messages">>,
  "parentId" | "timestamp"
>;

const alert: Row = { role: "user", content: "Sandbox stopped", isSystemAlert: true };
const event: Row = {
  role: "user",
  content: "",
  taskEvent: { field: "title", newValue: "Invoices" },
};
const ask: Row = { role: "user", content: "Seed the invoices table" };
const reply: Row = {
  role: "assistant",
  content: "Seeded 12 invoices.",
  finishedAt: 5,
};

function times(row: Row, count: number): Row[] {
  return Array.from({ length: count }, () => row);
}

async function chatWith(rows: Row[]) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      clerkId: CLERK_ID,
    });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Seed invoices",
      status: "active",
      numId: 1,
    });
    const chatId = await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
    });
    const messageIds = [];
    for (const [timestamp, row] of rows.entries()) {
      messageIds.push(
        await ctx.db.insert("messages", {
          ...row,
          ...(row === ask ? { userId } : {}),
          parentId: chatId,
          timestamp,
        }),
      );
    }
    return { sessionId, chatId, messageIds };
  });
  return { asUser: t.withIdentity({ subject: CLERK_ID }), ...ids };
}

describe("sessions.getFirstMessagePreview", () => {
  test.each([
    ["skips leading events, alerts and blank messages", [event, alert, { ...ask, content: " " }, ask], ask.content],
    ["finds a message in the 30th row", [...times(alert, 29), ask], ask.content],
    ["stops after 30 rows", [...times(alert, 30), ask], null],
    ["is null with no user row", times(reply, 3), null],
  ])("%s", async (_name, rows, expected) => {
    const f = await chatWith(rows);
    expect(
      await f.asUser.query(api.sessions.getFirstMessagePreview, { id: f.sessionId }),
    ).toBe(expected);
  }, TIMEOUT_MS);
});

describe("composerPredictionContext.getPredictionTarget", () => {
  test.each([
    ["skips trailing alerts and events", [ask, reply, alert, event], 1],
    ["does not count events towards its limit", [ask, reply, ...times(event, 40), ...times(alert, 29)], 1],
    ["stops after 30 alerts", [ask, reply, ...times(alert, 30)], null],
    ["is null when the newest message is the user's", [ask, reply, ask], null],
    ["is null while Eva still works", [ask, reply, { ...reply, finishedAt: undefined }], null],
  ])("%s", async (_name, rows, targetIndex) => {
    const f = await chatWith(rows);
    expect(
      await f.asUser.query(api.composerPredictionContext.getPredictionTarget, {
        parentId: f.chatId,
      }),
    ).toBe(targetIndex === null ? null : (f.messageIds[targetIndex] ?? null));
  }, TIMEOUT_MS);
});
