import { describe, expect, test, vi } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import type { Id, api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { z } from "zod";
import { prefetchPrReview, prListQuery, prOverviewQuery, prErrorMessage, putNewerResult, toPrDiffData } from "./prReviewQueries";

const DIFF = `diff --git a/src/one.ts b/src/one.ts
index 1111111..2222222 100644
--- a/src/one.ts
+++ b/src/one.ts
@@ -1,3 +1,3 @@
 const a = 1;
-const b = 2;
+const b = 3;
 const c = 4;
diff --git a/src/two.ts b/src/two.ts
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/src/two.ts
@@ -0,0 +1,2 @@
+export const two = 2;
+export const three = 3;
`;

describe("toPrDiffData", () => {
  test("splits the raw diff into per-file entries and passes the rest through", () => {
    const data = toPrDiffData({
      diff: DIFF,
      truncated: true,
      baseSha: "base",
      headSha: "head",
      workBranch: null,
      repoUrl: "https://github.com/eva/eva",
    });

    expect(data.entries.map((entry) => entry.path)).toEqual([
      "src/one.ts",
      "src/two.ts",
    ]);
    expect(data.entries.map((entry) => entry.status)).toEqual([
      "modified",
      "added",
    ]);
    expect(data.entries[0]).toMatchObject({
      additions: 1,
      deletions: 1,
      contextLines: 2,
      hunkCount: 1,
    });
    expect(data).toMatchObject({
      truncated: true,
      baseSha: "base",
      headSha: "head",
      workBranch: null,
      repoUrl: "https://github.com/eva/eva",
    });
  });

  test("an empty diff yields no entries rather than one empty file", () => {
    const data = toPrDiffData({
      diff: "",
      truncated: false,
      baseSha: "base",
      headSha: "head",
      workBranch: null,
      repoUrl: "https://github.com/eva/eva",
    });

    expect(data.entries).toEqual([]);
  });
});

describe("prErrorMessage", () => {
  test("prefers the error's own message, falling back when there is none", () => {
    expect(prErrorMessage(new Error("Not Found"), "fallback")).toBe(
      "Not Found",
    );
    expect(prErrorMessage(new Error(""), "fallback")).toBe("fallback");
    expect(prErrorMessage(null, "fallback")).toBe("fallback");
  });
});

test("Reviews reuses list requests and repeated hover starts only one overview", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
  const repoId = z.custom<Id<"githubRepos">>().parse("repo");
  const list = vi.fn(async () => ({ rows: [], next: null }));
  const options = prListQuery(list, repoId, "open");
  await Promise.all([client.fetchQuery(options), client.fetchQuery(options)]);
  await client.fetchQuery(options);
  expect(list).toHaveBeenCalledTimes(1);
  await client.fetchQuery(prListQuery(list, repoId, "closed"));
  expect(list).toHaveBeenCalledTimes(2);

  const overview = vi.fn(async () => { throw new Error("offline"); });
  prefetchPrReview(client, overview, repoId, 4);
  prefetchPrReview(client, overview, repoId, 4);
  const query = prOverviewQuery(overview, repoId, 4);
  await expect(client.fetchQuery(query)).rejects.toThrow("offline");
  expect(overview).toHaveBeenCalledTimes(1);
  expect(client.getQueryCache().getAll().map(item => item.queryKey[1])).toEqual(["list", "list", "overview"]);
  client.clear();
});

test("Reviews keeps the prior list on refresh and deduplicates a moving page boundary", async () => {
  const repoId = z.custom<Id<"githubRepos">>().parse("repo");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const row = (number: number) => ({
    number, title: "Review " + number, state: "open", draft: false,
    authorLogin: null, updatedAt: "2026-12-20T00:00:00Z", createdAt: "2026-12-20T00:00:00Z", htmlUrl: "/pull/" + number,
  } satisfies FunctionReturnType<typeof api.github.listPullRequests>[number]);
  const key = ["pr", "list", repoId, "open"];
  client.setQueryData(key, [row(2), row(1)]);
  const options = prListQuery(async ({ after }) => {
    if (!after) return { rows: [row(3), row(2)], next: "cursor" };
    expect(client.getQueryData(key)).toEqual([row(2), row(1)]);
    return { rows: [row(2), row(1)], next: null };
  }, repoId, "open");
  expect(await client.fetchQuery(options)).toEqual([row(3), row(2), row(1)]);
  client.clear();
});

test("a fetch that started before a merge does not land on top of the reloaded pull request", async () => {
  const repoId = z.custom<Id<"githubRepos">>().parse("repo");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const row = (title: string) => z.custom<FunctionReturnType<typeof api.github.getPullRequestOverview>>().parse({ title });
  const slow = Promise.withResolvers<ReturnType<typeof row>>();
  const query = prOverviewQuery(() => slow.promise, repoId, 4);
  client.setQueryData(query.queryKey, row("cached"));
  const refetch = client.fetchQuery(query).catch(() => undefined);
  await putNewerResult(client, query.queryKey, () => row("merged"));
  slow.resolve(row("open"));
  await refetch;
  expect(client.getQueryData(query.queryKey)?.title).toBe("merged");
  client.clear();
});
