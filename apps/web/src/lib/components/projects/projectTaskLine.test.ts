import { describe, expect, it } from "bun:test";
import {
  projectStatusCountsLine,
  projectTaskFacts,
  projectPullRequestLine,
  projectPullRequestsNewestFirst,
  projectPullRequestTitle,
  projectTaskPromptAction,
  projectTaskRowLine,
  projectTaskSummaryLine,
  projectTaskView,
  type ProjectTaskView,
  type SummarizableProjectTaskRow,
} from "@eva/shared/projectView";

const view = (
  displayStatus: ProjectTaskView["displayStatus"],
  needsYou?: ProjectTaskView["needsYou"],
): ProjectTaskView => ({
  stage: "todo",
  displayStatus,
  needsYou,
  waitingForCoordinator: false,
  running: false,
});

const task = (row: SummarizableProjectTaskRow & { locked?: boolean }) => row;

const none = {
  notes: undefined,
  failed: false,
  otherRepoLabel: undefined,
};

describe("projectTaskSummaryLine", () => {
  it("says why a Needs you task needs you, with its PR or its question", () => {
    const row = task({
      numId: 905,
      status: "done",
      prUrl: "https://github.com/acme/web/pull/9003",
      prState: "open",
    });
    expect(projectTaskSummaryLine(row, view("blocked", "review"), none)).toBe(
      "#905 · Needs you: review PR #9003",
    );
    expect(
      projectTaskSummaryLine(row, view("blocked", "question"), {
        ...none,
        notes: { ask: "Which DB?", reports: [] },
      }),
    ).toBe("#905 · Asks: Which DB?");
    expect(
      projectTaskSummaryLine({ status: "in_progress" }, view("blocked", "failed"), none),
    ).toBe("Failed twice");
  });

  it("shows the project number, and the repo-wide number only when there is none", () => {
    const row = { status: "in_progress" as const, prState: "draft" as const };
    expect(
      projectTaskSummaryLine(task({ ...row, taskNumber: 61, numId: 1237 }), view("idle"), none),
    ).toBe("#61 · Waiting for a free slot");
    expect(
      projectTaskSummaryLine(task({ ...row, numId: 1237 }), view("idle"), none),
    ).toBe("#1237 · Waiting for a free slot");
  });

  it("keeps only the number, and a second line only for an action reason", () => {
    const line = (
      row: SummarizableProjectTaskRow,
      rowView: ProjectTaskView,
      extra: Partial<Parameters<typeof projectTaskRowLine>[2]> = {},
    ) => {
      const { number, actionReason } = projectTaskRowLine(row, rowView, { ...none, ...extra });
      return [number, actionReason];
    };
    const draft = { taskNumber: 61, numId: 1237, status: "business_review" as const, prState: "draft" as const, phaseLabel: "Phase 61" };
    expect(line(draft, view("idle"))).toEqual(["#61", undefined]);
    expect(line({ ...draft, status: "todo" }, { ...view("idle"), withCoordinator: true } as ProjectTaskView, { notes: { ask: undefined, reports: ["a"] } })).toEqual(["#61", undefined]);
    expect(line(draft, view("working"))).toEqual(["#61", undefined]);
    expect(line({ ...draft, status: "done", prUrl: "https://github.com/acme/web/pull/1788", prState: "open" }, view("blocked", "review"))).toEqual(["#61", "Needs you: review PR #1788"]);
    expect(line(draft, view("blocked", "failed"))).toEqual(["#61", "Failed twice"]);
    expect(line(draft, view("working"), { failed: true })).toEqual(["#61", "Run failed, Eva will retry"]);
    expect(line(draft, view("blocked", "question"), { notes: { ask: "Which DB?", reports: [] } })).toEqual(["#61", "Asks: Which DB?"]);
    expect(projectTaskRowLine(draft, view("idle"), none).full).toBe("#61 · Waiting for a free slot · Phase 61");
  });

  it("puts a stopped review task in Needs you only with an open PR, and its line agrees", () => {
    const line = (prState: "draft" | "merged" | "open") => {
      const row = {
        _id: "t",
        taskNumber: 12,
        numId: 640,
        status: "business_review" as const,
        prUrl: "https://github.com/acme/web/pull/1788",
        prState,
      };
      const rowView = projectTaskView(row, false);
      return `${rowView.displayStatus}: ${projectTaskSummaryLine(row, rowView, none)}`;
    };
    expect(line("draft")).toBe("idle: #12 · Draft PR");
    expect(line("merged")).toBe("idle: #12 · PR merged");
    expect(line("open")).toBe("blocked: #12 · Needs you: review PR #1788");
  });

  it("adds the other repo, the phase and the report count", () => {
    const row = task({ numId: 7, status: "todo", phaseLabel: "Phase 2" });
    expect(
      projectTaskSummaryLine(row, view("idle"), {
        ...none,
        otherRepoLabel: "api",
        notes: { ask: undefined, reports: ["a", "b"] },
      }),
    ).toBe("#7 · Waiting for a free slot · api · Phase 2 · 2 reports");
  });

  it("says how an Archived task ended", () => {
    expect(
      projectTaskSummaryLine(
        { status: "done", prUrl: "https://x/pull/1", prState: "merged" },
        view("archived"),
        none,
      ),
    ).toBe("Merged");
    expect(
      projectTaskSummaryLine({ status: "cancelled" }, view("archived"), none),
    ).toBe("Cancelled");
  });

  it("names a task the coordinator holds, and where it went", () => {
    expect(
      projectTaskSummaryLine(
        task({ numId: 908, status: "todo" }),
        { ...view("idle"), withCoordinator: true },
        none,
      ),
    ).toBe("#908 · With Eva");
    expect(
      projectTaskSummaryLine(
        task({ numId: 908, status: "cancelled", mergedIntoTaskId: "t4" }),
        view("archived"),
        { ...none, numIdOf: (id) => (id === "t4" ? 904 : undefined) },
      ),
    ).toBe("#908 · Added to #904");
  });
});

describe("project task PRs and counts", () => {
  it("lists every PR newest first, each read as its own line", () => {
    const prs = projectPullRequestsNewestFirst([
      { prUrl: "https://github.com/acme/web/pull/1800", state: "merged" as const, title: "First", taskTitle: "Fast CI", taskNumId: 18, createdAt: 1 },
      { prUrl: "https://github.com/acme/web/pull/1803", state: "open" as const, taskTitle: "Fast CI", taskNumId: 18, createdAt: 3 },
      { prUrl: "https://github.com/acme/api/pull/7", state: "draft" as const, title: "API", repoName: "api", taskTitle: "Sync", taskNumId: 4, createdAt: 2 },
    ]);
    expect(prs.map((pr) => projectPullRequestLine(pr))).toEqual([
      "#1803 · via #18",
      "#7 · api · via #4",
      "#1800 · via #18",
    ]);
    expect(prs.map((pr) => projectPullRequestTitle(pr))).toEqual(["Fast CI", "API", "First"]);
    expect(
      projectPullRequestLine({ prUrl: "https://gitlab.com/a/-/merge_requests/12", state: "open", taskTitle: "x", createdAt: 0 }),
    ).toBe("12");
  });

  it("counts the non-empty statuses in list order", () => {
    expect(
      projectStatusCountsLine({
        working: 3,
        blocked: 2,
        idle: 0,
        archived: 1,
      }),
    ).toBe("2 needs you · 3 working · 1 archived");
  });
});

describe("projectTaskFacts", () => {
  const repos = [
    { _id: "r1", name: "web" },
    { _id: "r2", name: "api" },
    { _id: "r3", name: "docs", label: "Docs site" },
  ];
  const pr = (repoId: string, repoName: string, number: number) => ({
    prUrl: `https://github.com/acme/${repoName}/pull/${number}`,
    state: "open" as const,
    repoId,
    repoName,
    createdAt: number,
  });

  it("shows the status, the phase and a bare PR number on one repo", () => {
    const facts = projectTaskFacts(
      {
        _id: "t1",
        status: "in_progress",
        approvedAt: 1,
        repoId: "r1",
        phaseLabel: "Phase 2",
      },
      repos,
      [pr("r1", "web", 12)],
    );
    expect(facts.text).toBe("Working · Phase 2");
    expect(facts.prs.map((row) => row.label)).toEqual(["#12"]);
  });

  it("names each repo once on a multi-repo task", () => {
    const facts = projectTaskFacts(
      {
        _id: "t1",
        status: "code_review",
        approvedAt: 1,
        repoId: "r1",
        linkedRepoIds: ["r2", "r3"],
      },
      repos,
      [pr("r1", "web", 12), pr("r2", "api", 7)],
    );
    expect(facts.text).toBe("In review · Docs site");
    expect(facts.prs.map((row) => row.label)).toEqual(["web #12", "api #7"]);
  });

  it("reads To do for a todo task and Deleted once deleted", () => {
    expect(
      projectTaskFacts({ _id: "t1", status: "todo" }, repos, []).text,
    ).toBe("To do");
    expect(
      projectTaskFacts(
        { _id: "t1", status: "todo", archivedAt: 5 },
        repos,
        [],
      ).text,
    ).toBe("Deleted");
  });
});

describe("projectTaskPromptAction", () => {
  const open = { hasActiveRun: false, readOnly: false };
  it("shows With Eva while handed, Start once approved, nothing else", () => {
    expect(
      projectTaskPromptAction(
        { _id: "t1", status: "todo", approvedAt: 1, handedToCoordinatorAt: 1 },
        open,
      ),
    ).toBe("with_eva");
    expect(
      projectTaskPromptAction({ _id: "t1", status: "todo", approvedAt: 1 }, open),
    ).toBe("start");
    expect(
      projectTaskPromptAction({ _id: "t1", status: "todo" }, open),
    ).toBeUndefined();
    expect(
      projectTaskPromptAction(
        { _id: "t1", status: "todo", approvedAt: 1 },
        { hasActiveRun: true, readOnly: false },
      ),
    ).toBeUndefined();
  });
});
