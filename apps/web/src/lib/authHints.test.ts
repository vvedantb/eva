import { originHints } from "@vvedantb/config";
import { fileURLToPath } from "node:url";
import { expect, test } from "bun:test";
import { authHints } from "../../vite/authHints";

test("the HTML starts Clerk JS and both connections without downloading Clerk UI", async () => {
  const hints = authHints(originHints());
  await hints.configResolved({
    root: fileURLToPath(new URL("../../", import.meta.url)),
    env: {
      VITE_CLERK_PUBLISHABLE_KEY: "pk_test_" + btoa("sample.clerk.accounts.dev$"),
      VITE_CONVEX_URL: "https://sample.convex.cloud",
    },
  });
  const tags = hints.transformIndexHtml();
  expect(tags.filter(tag => tag.tag === "script").map(tag => tag.attrs.src))
    .toEqual([expect.stringContaining("/clerk.browser.js")]);
  expect(tags.filter(tag => tag.attrs.rel === "preconnect").map(tag => tag.attrs.href))
    .toEqual(expect.arrayContaining(["https://sample.convex.cloud", "https://sample.clerk.accounts.dev"]));
});
