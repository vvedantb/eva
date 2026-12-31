import { describe, expect, it } from "bun:test";
import {
  canonicalReviewTab,
  isSessionSandboxTab,
  isTaskRouteSandboxTab,
  sandboxTabIdFromParam,
  splitCorruptedSandboxTabParam,
} from "./search-params";

describe("isTaskRouteSandboxTab", () => {
  it("accepts real task sandbox tabs", () => {
    expect(isTaskRouteSandboxTab("review")).toBe(true);
    expect(isTaskRouteSandboxTab("browser")).toBe(true);
    expect(isTaskRouteSandboxTab("files")).toBe(true);
    expect(isTaskRouteSandboxTab("artifacts")).toBe(true);
    expect(isTaskRouteSandboxTab("documents")).toBe(true);
    expect(isTaskRouteSandboxTab("terminal")).toBe(false);
  });

  it("rejects legacy diffs and corrupted segments", () => {
    expect(
      isTaskRouteSandboxTab(
        "diffs?diffFile=apps%2Fweb%2Fapp%2F(commissioner)%2Flist%2FCHCard.tsx",
      ),
    ).toBe(false);
    expect(isTaskRouteSandboxTab("diffs?diffView=split")).toBe(false);
  });
});

describe("isSessionSandboxTab", () => {
  it("keeps terminals out of the right-panel route vocabulary", () => {
    expect(isSessionSandboxTab("preview")).toBe(true);
    expect(isSessionSandboxTab("artifacts")).toBe(true);
    expect(isSessionSandboxTab("documents")).toBe(true);
    expect(isSessionSandboxTab("terminal")).toBe(false);
  });
});

describe("splitCorruptedSandboxTabParam", () => {
  it("returns null for clean tabs", () => {
    expect(splitCorruptedSandboxTabParam("diffs")).toBeNull();
    expect(splitCorruptedSandboxTabParam("preview")).toBeNull();
  });

  it("peels tab and diff search from a corrupted segment", () => {
    const path = "apps/web/app/(commissioner)/care_homes/list/CHCard.tsx";
    const encoded = encodeURIComponent(path);
    expect(
      splitCorruptedSandboxTabParam(`diffs?diffFile=${encoded}&diffView=split`),
    ).toEqual({
      tab: "diffs",
      diffFile: path,
      diffView: "split",
      file: undefined,
    });
  });

  it("peels a file-viewer path trapped in the files tab", () => {
    expect(
      splitCorruptedSandboxTabParam(
        "files?file=/vercel/sandbox/apps/web/src/foo.tsx",
      ),
    ).toEqual({
      tab: "files",
      diffFile: undefined,
      diffView: undefined,
      file: "/vercel/sandbox/apps/web/src/foo.tsx",
    });
  });
});

describe("sandboxTabIdFromParam", () => {
  it("returns a clean tab id when nuqs stuffed search into the segment", () => {
    expect(
      sandboxTabIdFromParam("files?file=/vercel/sandbox/package.json"),
    ).toBe("files");
    expect(sandboxTabIdFromParam("preview")).toBe("preview");
  });
});

describe("canonicalReviewTab", () => {
  it("answers to the Pull requests tab and its spelled-out slugs", () => {
    expect(canonicalReviewTab("prs")).toBe("prs");
    expect(canonicalReviewTab("pulls")).toBe("prs");
    expect(canonicalReviewTab("pull-requests")).toBe("prs");
  });

  it("still maps the slugs the three-tab layout replaced", () => {
    expect(canonicalReviewTab("overview")).toBe("summary");
    expect(canonicalReviewTab("commits")).toBe("timeline");
    expect(canonicalReviewTab("changes")).toBe("diffs");
    expect(canonicalReviewTab("nope")).toBeUndefined();
  });
});
