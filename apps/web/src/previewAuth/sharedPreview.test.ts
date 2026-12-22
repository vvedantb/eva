import { expect, test } from "bun:test";
import { openSharedPreview } from "./sharedPreview";

test("a warm link uses one action and keeps the new grant and deep path", async () => {
  const calls: object[] = [];
  const result = await openSharedPreview(
    {
      pathname: "/p/task/abc",
      search: "?port=4200&path=%2Forders%3Fa%3D1%23items",
    },
    async (args) => {
      calls.push(args);
      return { ready: true, url: "https://app.vercel.run/?__eva_grant=fresh" };
    },
  );
  expect(calls).toEqual([{ kind: "task", id: "abc", port: 4200, poll: false }]);
  expect(result).toBe(
    "https://app.vercel.run/orders?a=1&__eva_grant=fresh#items",
  );
});

test("a waking link only requests startup once and follows the current sandbox", async () => {
  const polls: boolean[] = [];
  const result = await openSharedPreview(
    { pathname: "/p/project/abc", search: "" },
    async ({ poll }) => {
      polls.push(poll);
      return { ready: poll, url: poll ? "https://new.vercel.run/" : "" };
    },
  );
  expect(polls).toEqual([false, true]);
  expect(result).toBe("https://new.vercel.run/");
});

test("denied access never triggers a wake retry", async () => {
  let calls = 0;
  await expect(
    openSharedPreview({ pathname: "/p/session/abc", search: "" }, async () => {
      calls++;
      throw new Error("Denied");
    }),
  ).rejects.toThrow("Denied");
  expect(calls).toBe(1);
});
