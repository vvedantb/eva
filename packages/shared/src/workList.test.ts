import { describe, expect, test } from "bun:test";
import { liveUnread, workAppGroups, workSections, type UnreadOf } from "./workList";

const web = { _id: "web", _creationTime: 1 };
const phone = { _id: "phone", _creationTime: 2 };

function session(_id: string, at: number, fields: { isExecuting?: boolean; isAwaitingAnswer?: boolean; hasUnread?: boolean; awake?: boolean; workStatus?: string } = {}, repo = web) {
  const { awake = false, hasUnread = false, ...marks } = fields;
  const status: "active" | "closed" = awake ? "active" : "closed";
  return { kind: "session" as const, _id, session: { _creationTime: at, status, hasUnread, ...marks }, repo };
}

function project(_id: string, at: number, fields: { running?: boolean; asksYou?: boolean; hasUnread?: boolean; awake?: boolean } = {}, repo = web) {
  const { awake = false, hasUnread = false, running = false, asksYou = false } = fields;
  const sandboxStatus: "active" | "closed" = awake ? "active" : "closed";
  return {
    kind: "project" as const,
    _id,
    project: { _creationTime: at, isAwaitingAnswer: false, sandboxStatus, hasUnread },
    status: { running, asksYou },
    repo,
  };
}

function sectionIds(items: Parameters<typeof workSections>[0], { unreadOf = liveUnread }: { unreadOf?: UnreadOf } = {}) {
  return workSections(items, { order: "updated_at", unreadOf }).map((section) => [
    section.key,
    section.rows.map((row) => row._id),
  ]);
}

describe("Work list by status", () => {
  test("needs you and unread mix projects and sessions; sleeping work splits by kind", () => {
    expect(
      sectionIds([
        session("s-asks", 1, { isAwaitingAnswer: true, isExecuting: true }),
        project("p-asks", 2, { asksYou: true }),
        session("s-news", 3, { hasUnread: true, awake: true }),
        project("p-news", 4, { hasUnread: true }),
        session("s-asleep", 5),
        project("p-asleep", 6),
      ]),
    ).toEqual([
      ["needs_you", ["p-asks", "s-asks"]],
      ["unread", ["p-news", "s-news"]],
      ["projects", ["p-asleep"]],
      ["sessions", ["s-asleep"]],
    ]);
  });

  test("working holds running work, even when unread or awake; awake holds work whose sandbox is only on", () => {
    expect(
      sectionIds([
        session("s-awake", 9, { awake: true }),
        project("p-running", 1, { running: true, hasUnread: true }),
        session("s-running", 2, { isExecuting: true, awake: true }),
        project("p-awake", 8, { awake: true }),
      ]),
    ).toEqual([
      ["working", ["s-running", "p-running"]],
      ["awake", ["s-awake", "p-awake"]],
      ["projects", []],
      ["sessions", []],
    ]);
  });

  test("a session that has not started shows under To Do, above sleeping work", () => {
    expect(sectionIds([session("s-asleep", 2, { workStatus: "in_progress" }), session("s-todo", 1, { workStatus: "todo" })])).toEqual([
      ["todo", ["s-todo"]],
      ["projects", []],
      ["sessions", ["s-asleep"]],
    ]);
  });

  test("Projects and Sessions show even with no rows", () => {
    expect(sectionIds([])).toEqual([["projects", []], ["sessions", []]]);
  });

  test("the open chat keeps the section it had when it opened", () => {
    expect(sectionIds([session("s-open", 1)], { unreadOf: (row) => row._id === "s-open" })[0]).toEqual(["unread", ["s-open"]]);
  });

  test("a session linked into a second app shows once", () => {
    expect(sectionIds([session("s-linked", 1), session("s-linked", 1, {}, phone)])).toEqual([["projects", []], ["sessions", ["s-linked"]]]);
  });
});

test("by app: apps by latest work, each with its projects and sessions", () => {
  const groups = workAppGroups([web, phone], [session("s-web", 1), project("p-phone", 9, {}, phone), session("s-phone", 2, {}, phone)], {
    appOrder: "updated_at",
    order: "updated_at",
  });
  expect(groups.map((group) => [group.repo._id, group.projects.map((row) => row._id), group.sessions.map((row) => row._id)])).toEqual([
    ["phone", ["p-phone"], ["s-phone"]],
    ["web", [], ["s-web"]],
  ]);
});

test("by app: a computer shows only while it has chats, and an app always", () => {
  const laptop = { _id: "laptop", _creationTime: 3, computerId: "computer" };
  const shown = (items: Parameters<typeof workSections>[0]) =>
    workAppGroups([web, laptop], items, { appOrder: "updated_at", order: "updated_at" }).map(({ repo }) => repo._id);
  expect(shown([])).toEqual(["web"]);
  expect(shown([session("s-laptop", 5, {}, laptop)])).toEqual(["laptop", "web"]);
});
