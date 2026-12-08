import { describe, expect, it } from "bun:test";
import {
  hrefToNavigateOptions,
  repoHref,
  repoPublicHref,
  toDisplayRepoHref,
  toInternalRepoHref,
} from "./repoUrl";

describe("repoUrl monorepo slash rewrite", () => {
  it("repoHref is the public slash form", () => {
    expect(repoHref("evalucom", "carepulse-ts", "apps/web")).toBe(
      "/evalucom/carepulse-ts/web",
    );
  });

  it("round-trips slash ↔ dash", () => {
    const slash = "/evalucom/carepulse-ts/web/quick-tasks/204";
    const dash = "/evalucom/carepulse-ts--web/quick-tasks/204";
    expect(toInternalRepoHref(slash)).toBe(dash);
    expect(toDisplayRepoHref(dash)).toBe(slash);
  });

  it("does not treat repo sections as app names", () => {
    expect(toInternalRepoHref("/evalucom/carepulse-ts/quick-tasks")).toBe(
      "/evalucom/carepulse-ts/quick-tasks",
    );
    expect(toInternalRepoHref("/evalucom/carepulse-ts/drafts")).toBe(
      "/evalucom/carepulse-ts/drafts",
    );
  });

  it("preserves the query/hash suffix in both directions", () => {
    expect(
      toInternalRepoHref("/evalucom/carepulse-ts/web/quick-tasks/204?draft=1"),
    ).toBe("/evalucom/carepulse-ts--web/quick-tasks/204?draft=1");
    expect(
      toDisplayRepoHref("/evalucom/carepulse-ts--web/sessions#thread-9"),
    ).toBe("/evalucom/carepulse-ts/web/sessions#thread-9");
  });

  it("leaves global (non-repo) prefixes untouched", () => {
    expect(toInternalRepoHref("/teams/design/activity")).toBe(
      "/teams/design/activity",
    );
    expect(toInternalRepoHref("/settings/profile/edit")).toBe(
      "/settings/profile/edit",
    );
  });

  it("does not double-encode an already-internal dash href", () => {
    expect(toInternalRepoHref("/evalucom/carepulse-ts--web/dashboard")).toBe(
      "/evalucom/carepulse-ts--web/dashboard",
    );
  });

  it("leaves single-repo hrefs unchanged", () => {
    expect(toDisplayRepoHref("/evalucom/carepulse-ts/sessions")).toBe(
      "/evalucom/carepulse-ts/sessions",
    );
    expect(toInternalRepoHref("/evalucom/carepulse-ts/sessions")).toBe(
      "/evalucom/carepulse-ts/sessions",
    );
  });

  it("splits a comment anchor out of a notification href", () => {
    expect(
      hrefToNavigateOptions(
        "/evalucom/carepulse-ts/web/quick-tasks/204?comment=abc123",
      ),
    ).toEqual({
      to: "/evalucom/carepulse-ts--web/quick-tasks/204",
      search: { comment: "abc123" },
    });
  });

  it("leaves an href with no search untouched", () => {
    expect(hrefToNavigateOptions("/evalucom/carepulse-ts/quick-tasks/204"))
      .toEqual({
        to: "/evalucom/carepulse-ts/quick-tasks/204",
        search: {},
      });
  });

  it("repoPublicHref yields slash form for shareable links", () => {
    expect(repoPublicHref("evalucom", "carepulse-ts", "apps/web")).toBe(
      "/evalucom/carepulse-ts/web",
    );
    expect(repoPublicHref("evalucom", "carepulse-ts")).toBe(
      "/evalucom/carepulse-ts",
    );
  });
});

describe("repoUrl app named like a repo section", () => {
  it("keeps the router form so the link opens the app, not the section", () => {
    const href = repoHref("acme", "mono", "apps/docs");
    expect(href).toBe("/acme/mono--docs");
    expect(toInternalRepoHref(`${href}/sessions/3`)).toBe("/acme/mono--docs/sessions/3");
    expect(toDisplayRepoHref("/acme/mono--settings/stats")).toBe("/acme/mono--settings/stats");
  });

  it("still treats a section under a plain repo as that section", () => {
    expect(toInternalRepoHref("/acme/mono/docs/4")).toBe("/acme/mono/docs/4");
  });
});
