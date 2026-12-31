import { describe, expect, test } from "bun:test";
import { QUICK_TASK_LIST_DEFAULTS } from "./quickTaskFilters";
import type { ProjectListStatus } from "./projectView";
import { boardCards, boardMove, boardProjects, boardReviewGroups } from "./workBoard";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;

function review(userId: string, askedAt: number) {
  return { askedAt, waitingOn: [{ userId, askedAt }] };
}

function project(id: string, stage: ProjectListStatus["stage"], extra: { tags?: string[]; userId?: string; rawInput?: string; personal?: true; at?: number; askedAt?: number } = {}) {
  return {
    project: { _id: id, _creationTime: extra.at ?? NOW - DAY, title: id, rawInput: extra.rawInput ?? "", userId: extra.userId ?? "ana", tags: extra.tags, personal: extra.personal },
    status: { stage, review: stage === "in_review" ? review("ana", extra.askedAt ?? 1) : undefined },
  };
}

const ids = (rows: ReturnType<typeof project>[]) => rows.map((row) => row.project._id);

describe("boardProjects", () => {
  const rows = [
    project("old", "todo", { at: NOW - 40 * DAY, tags: ["bug"] }),
    project("new", "in_progress", { userId: "bo", rawInput: "Rebuild the network page" }),
    project("review", "in_review", { at: NOW - 2 * DAY }),
    project("personal", "in_progress", { personal: true }),
  ];
  const shown = (patch: Partial<typeof QUICK_TASK_LIST_DEFAULTS>) => ids(boardProjects(rows, { ...QUICK_TASK_LIST_DEFAULTS, ...patch }, NOW));

  test("applies every Board filter to projects", () => {
    expect(shown({})).toEqual(["new", "review", "old"]);
    expect(shown({ show: "sessions" })).toEqual([]);
    expect(shown({ tags: ["bug"] })).toEqual(["old"]);
    expect(shown({ user: "bo" })).toEqual(["new"]);
    expect(shown({ timeRange: "30d" })).toEqual(["new", "review"]);
    expect(shown({ statuses: ["in_review"] })).toEqual(["review"]);
    expect(shown({ q: "NETWORK" })).toEqual(["new"]);
  });
});

describe("boardReviewGroups", () => {
  test("puts projects above sessions that waited longer", () => {
    const session = { _id: "s", title: "s", workStatus: "in_progress" as const, review: review("ana", 1) };
    const cards = boardCards([project("p", "in_review", { askedAt: 5 }), project("open", "todo")], [session]);
    expect(boardReviewGroups(cards, "ana").map((group) => group.rows.map((card) => card._id))).toEqual([["p", "s"]]);
  });
});

describe("boardMove", () => {
  test("a project moves only into or out of Done", () => {
    expect(boardMove({ kind: "project", column: "in_review" }, "done")).toEqual({ kind: "project", completed: true });
    expect(boardMove({ kind: "project", column: "done" }, "todo")).toEqual({ kind: "project", completed: false });
    expect(boardMove({ kind: "project", column: "todo" }, "in_progress").kind).toBe("refused");
    expect(boardMove({ kind: "project", column: "todo" }, "todo").kind).toBe("none");
  });

  test("a session takes the column's status, except into or out of review", () => {
    expect(boardMove({ kind: "session", column: "todo" }, "in_progress")).toEqual({ kind: "session", status: "in_progress" });
    expect(boardMove({ kind: "session", column: "in_review" }, "done")).toEqual({ kind: "session", status: "done" });
    expect(boardMove({ kind: "session", column: "todo" }, "in_review").kind).toBe("refused");
    expect(boardMove({ kind: "session", column: "in_review" }, "todo").kind).toBe("refused");
  });
});
