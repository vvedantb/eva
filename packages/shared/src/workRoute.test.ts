import { describe, expect, test } from "bun:test";
import { needsLegacyTaskLookup, projectHasSession, resolveProjectTaskRoute } from "./workRoute";

const base = { basePath: "/acme/web", projectNumId: 3, numId: 12 };

describe("resolveProjectTaskRoute", () => {
  test("a session number in the project stays", () => {
    const inProject = projectHasSession([{ numId: 7 }, { numId: 12 }], 12);
    expect(needsLegacyTaskLookup(inProject)).toBe(false);
    expect(resolveProjectTaskRoute({ ...base, inProject, legacy: undefined })).toEqual({ kind: "show" });
  });

  test("an old task number redirects to its session in the project", () => {
    const inProject = projectHasSession([{ numId: 7 }], 12);
    expect(needsLegacyTaskLookup(inProject)).toBe(true);
    expect(resolveProjectTaskRoute({ ...base, inProject, legacy: { sessionNumId: 140, projectNumId: 3 } })).toEqual({
      kind: "redirect",
      href: "/acme/web/projects/3/140",
    });
  });

  test("an old task number that left its project redirects to the session page", () => {
    expect(resolveProjectTaskRoute({ ...base, inProject: false, legacy: { sessionNumId: 140 } })).toEqual({
      kind: "redirect",
      href: "/acme/web/sessions/140",
    });
  });

  test("waits for rows, then for the old number lookup", () => {
    expect(resolveProjectTaskRoute({ ...base, inProject: projectHasSession(undefined, 12), legacy: undefined })).toEqual({ kind: "loading" });
    expect(resolveProjectTaskRoute({ ...base, inProject: false, legacy: undefined })).toEqual({ kind: "loading" });
    expect(resolveProjectTaskRoute({ ...base, inProject: false, legacy: null })).toEqual({ kind: "notFound" });
  });
});
