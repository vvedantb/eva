import { expect, test } from "bun:test";
import { inboxChatRefFromHref } from "@eva/shared/inbox";

test("a link names its chat", () => {
  const base = "/vvedantb/eva/web";
  expect(inboxChatRefFromHref(`${base}/quick-tasks/450`)).toEqual({ kind: "task", numId: 450 });
  expect(inboxChatRefFromHref(`${base}/projects/7/902/activity`)).toEqual({ kind: "task", numId: 902 });
  expect(inboxChatRefFromHref(`${base}/projects/7?tasks=906&task=906`)).toEqual({ kind: "task", numId: 906 });
  expect(inboxChatRefFromHref(`${base}/projects/7/sandbox/replies?thread=x`)).toEqual({ kind: "project", numId: 7 });
  expect(inboxChatRefFromHref("/vvedantb/eva/sessions/412")).toEqual({ kind: "session", numId: 412 });
  expect(inboxChatRefFromHref(`${base}/docs/3`)).toBeUndefined();
});
