import { expect, test } from "bun:test";
import fc from "fast-check";
import {
  repoHref,
  toDisplayRepoHref,
  toInternalRepoHref,
} from "../../../../apps/web/src/lib/utils/repoUrl";

const slug = fc.stringMatching(/^[a-z0-9][a-z0-9_.]{0,11}(-[a-z0-9_.]{1,6}){0,2}$/);
const owner = slug;
const name = slug;
const appName = fc.oneof(
  slug,
  fc.constantFrom("web", "docs", "api", "admin", "mobile", "settings", "stats", "inbox", "projects"),
);
const rootDirectory = fc.tuple(fc.constantFrom("apps", "packages", "services/x"), appName);
const tail = fc.array(slug, { maxLength: 3 }).map((parts) => parts.map((part) => `/${part}`).join(""));
const suffix = fc.constantFrom("", "?tab=preview", "#top", "?a=1&b=2#c");

test("a0eb1befc: a monorepo app's public href is slash form and never shows repo--app", () => {
  fc.assert(
    fc.property(owner, name, rootDirectory, ([dir, app], ownerName, repoName) => {
      const href = repoHref(ownerName, repoName, `${dir}/${app}`);
      expect(href).toBe(`/${ownerName}/${repoName}/${app}`);
      expect(href.includes("--")).toBe(false);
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

test("8770e85a9: converting to the internal href is idempotent", () => {
  fc.assert(
    fc.property(owner, name, fc.option(appName, { nil: undefined }), tail, suffix, (ownerName, repoName, app, rest, query) => {
      const href = `/${ownerName}/${repoName}${app === undefined ? "" : `/${app}`}${rest}${query}`;
      const once = toInternalRepoHref(href);
      expect(toInternalRepoHref(once)).toBe(once);
      expect(toDisplayRepoHref(toDisplayRepoHref(href))).toBe(toDisplayRepoHref(href));
    }),
  );
});
