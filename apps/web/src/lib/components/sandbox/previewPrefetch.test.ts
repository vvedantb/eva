import { expect, test, jest } from "bun:test";
import { z } from "zod";
import type { Id } from "@eva/backend";
import {
  preparePreview,
  takePreview,
  reloadHintFor,
  parseReloadHint,
} from "./previewPrefetch";

const target = {
  repoId: z.custom<Id<"githubRepos">>().parse("repo"),
  sandboxId: "s1",
  port: 3000,
};
const result = {
  ready: true,
  port: 3000,
  url: "https://app.vercel.run/?__eva_grant=test",
};

test("hover and focus share one short-lived, single-consumer request", async () => {
  let calls = 0;
  const load = async (args: { warmOnly: boolean }) => {
    expect(args.warmOnly).toBe(true);
    calls++;
    return result;
  };
  preparePreview("session", target, load);
  preparePreview("session", target, load);
  expect(takePreview("different", target)).toBeNull();
  expect(takePreview("session", { ...target, port: 5173 })).toBeNull();
  expect(takePreview("session", { ...target, sandboxId: "s2" })).toBeNull();
  expect(await takePreview("session", target)).toEqual(result);
  expect(takePreview("session", target)).toBeNull();
  expect(calls).toBe(1);
});

test("misses and errors leave the regular preview loader in charge", async () => {
  preparePreview("session", target, async () => ({ ...result, ready: false }));
  expect(await takePreview("session", target)).toBeNull();
  preparePreview("session", target, async () => {
    throw new Error("unavailable");
  });
  expect(await takePreview("session", target)).toBeNull();
});

test("an unused preview expires in memory", () => {
  jest.useFakeTimers();
  try {
    preparePreview("session", target, async () => result);
    jest.advanceTimersByTime(9000);
    expect(takePreview("session", target)).toBeNull();
  } finally {
    jest.useRealTimers();
  }
});

test("reload hints carry no grant or app path and expire on a different route or after 30 seconds", () => {
  const raw = reloadHintFor(
    target,
    "https://app.vercel.run/private?__eva_grant=secret#notes",
    "/chat",
  );
  expect(raw).not.toContain("secret");
  expect(raw).not.toContain("private");
  expect(parseReloadHint(raw, "/chat")?.origin).toBe("https://app.vercel.run");
  expect(parseReloadHint(raw, "/other")).toBeUndefined();
  expect(
    parseReloadHint(
      JSON.stringify({ ...JSON.parse(raw), at: Date.now() - 31000 }),
      "/chat",
    ),
  ).toBeUndefined();
});
