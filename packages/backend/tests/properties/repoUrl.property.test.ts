import { expect, test } from "bun:test";
import fc from "fast-check";
import { REPO_SECTIONS } from "@eva/shared";
import {
  repoHref,
  toDisplayRepoHref,
  toInternalRepoHref,
} from "../../../../apps/web/src/lib/utils/repoUrl";

const slug = fc.stringMatching(/^[a-z0-9][a-z0-9_.]{0,11}(-[a-z0-9_.]{1,6}){0,2}$/);
const owner = fc.tuple(slug, fc.nat({ max: 999 })).map(([base, n]) => `${base}${n}`);
const name = slug;
const appName = fc
  .oneof(slug, fc.constantFrom("web", "api", "admin", "mobile", "dashboard"))
  .filter((app) => !REPO_SECTIONS.has(app));
const parentDir = fc.constantFrom("apps", "packages", "services/x");
const tail = fc.array(slug, { maxLength: 3 }).map((parts) => parts.map((part) => `/${part}`).join(""));
const suffix = fc.constantFrom("", "?tab=preview", "#top", "?a=1&b=2#c");

test("a0eb1befc: a monorepo app's public href is slash form and maps back to the router's repo--app form", () => {
  fc.assert(
    fc.property(owner, name, parentDir, appName, (ownerName, repoName, dir, app) => {
      const href = repoHref(ownerName, repoName, `${dir}/${app}`);
      expect(href).toBe(`/${ownerName}/${repoName}/${app}`);
      expect(href.includes("--")).toBe(false);
      expect(toInternalRepoHref(href)).toBe(`/${ownerName}/${repoName}--${app}`);
    }),
  );
});

test("8770e85a9: an internal repo--app href survives display and back unchanged", () => {
  fc.assert(
    fc.property(owner, name, appName, tail, suffix, (ownerName, repoName, app, rest, query) => {
      const internal = `/${ownerName}/${repoName}--${app}${rest}${query}`;
      const display = toDisplayRepoHref(internal);
      expect(display).toBe(`/${ownerName}/${repoName}/${app}${rest}${query}`);
      expect(toInternalRepoHref(display)).toBe(internal);
    }),
  );
});

test("8770e85a9: converting between internal and display hrefs is idempotent", () => {
  fc.assert(
    fc.property(
      fc.oneof(owner, slug),
      name,
      fc.option(fc.oneof(appName, slug), { nil: undefined }),
      tail,
      suffix,
      (ownerName, repoName, app, rest, query) => {
        const href = `/${ownerName}/${repoName}${app === undefined ? "" : `/${app}`}${rest}${query}`;
        const internal = toInternalRepoHref(href);
        expect(toInternalRepoHref(internal)).toBe(internal);
        const display = toDisplayRepoHref(href);
        expect(toDisplayRepoHref(display)).toBe(display);
      },
    ),
  );
});
const segmentArb = fc.stringMatching(/^[a-z0-9][a-z0-9_.]{0,11}$/);

test("e08815582: /mcp/... routes are never rewritten into repo--app form", () => {
  fc.assert(
    fc.property(
      fc.array(segmentArb, { minLength: 1, maxLength: 5 }),
      fc.constantFrom("", "?client_id=a&state=b", "#frag", "?x=1#y"),
      (segments, suffix) => {
        const href = `/mcp/${segments.join("/")}${suffix}`;
        expect(toInternalRepoHref(href)).toBe(href);
      },
    ),
  );
});
