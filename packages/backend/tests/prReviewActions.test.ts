import { convexTest } from "convex-test";
import actionCache from "@convex-dev/action-cache/test";
import { beforeEach, describe, expect, mock, test, vi } from "bun:test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import * as GithubAuth from "../convex/githubAuth";
import { modules } from "./_helpers/convexModules";

const github = {
  list: vi.fn(),
  createReview: vi.fn(),
  merge: vi.fn(),
  createComment: vi.fn(),
  update: vi.fn(),
  get: vi.fn(),
  requestReviewers: vi.fn(),
  removeRequestedReviewers: vi.fn(),
  addAssignees: vi.fn(),
  removeAssignees: vi.fn(),
  addLabels: vi.fn(),
  removeLabel: vi.fn(async () => {}),
  listCollaborators: vi.fn(),
  listLabelsForRepo: vi.fn(),
  graphql: vi.fn(),
};

const actualGithubAuth = { ...GithubAuth };
mock.module("../convex/githubAuth", () => ({
  ...actualGithubAuth,
  getInstallationOctokit: async () => ({
    rest: {
      pulls: {
        list: github.list,
        createReview: github.createReview,
        merge: github.merge,
        update: github.update,
        get: github.get,
        requestReviewers: github.requestReviewers,
        removeRequestedReviewers: github.removeRequestedReviewers,
      },
      issues: {
        createComment: github.createComment,
        addAssignees: github.addAssignees,
        removeAssignees: github.removeAssignees,
        addLabels: github.addLabels,
        removeLabel: github.removeLabel,
        listLabelsForRepo: github.listLabelsForRepo,
      },
      repos: { listCollaborators: github.listCollaborators },
    },
    graphql: github.graphql,
  }),
}));

const CLERK_ID = "clerk|pr-review";
const TIMEOUT_MS = 30_000;

async function fixture() {
  const t = convexTest(schema, modules);
  actionCache.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: CLERK_ID });
    const strangerId = await ctx.db.insert("users", {});
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "acme",
      name: "widgets",
      installationId: 1,
      connectedBy: userId,
    });
    const strangerRepoId = await ctx.db.insert("githubRepos", {
      owner: "someone",
      name: "else",
      installationId: 2,
      connectedBy: strangerId,
    });
    return { repoId, strangerRepoId };
  });
  return { ids, asUser: t.withIdentity({ subject: CLERK_ID }) };
}

const SEEN_SHA = "a".repeat(40);

describe("pull request review actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    github.graphql.mockResolvedValue(null);
  });

  test("review list projects closed and merged PRs and follows only necessary cursors", async () => {
    const { ids, asUser } = await fixture();
    const page = (number: number, state: string, endCursor: string | null) => ({
      repository: {
        pullRequests: {
          nodes: [{
            number, state, title: "Review", isDraft: false,
            author: number === 2 ? { __typename: "Bot", login: "eva" } : null,
            createdAt: "2026-11-09T10:00:00Z", updatedAt: "2026-11-10T10:00:00Z",
            url: "https://github.com/acme/widgets/pull/" + number,
          }],
          pageInfo: { hasNextPage: endCursor !== null, endCursor },
        },
      },
    });
    github.graphql.mockResolvedValueOnce(page(2, "MERGED", "next")).mockResolvedValueOnce(page(1, "CLOSED", null));
    const rows = await asUser.action(api.github.listPullRequests, { repoId: ids.repoId, state: "closed" });
    expect(rows.map(row => [row.number, row.state, row.authorLogin])).toEqual([[2, "closed", "eva[bot]"], [1, "closed", null]]);
    expect(github.graphql).toHaveBeenCalledTimes(2);
    expect(github.graphql).toHaveBeenLastCalledWith(expect.any(String), {
      owner: "acme", name: "widgets", states: ["CLOSED", "MERGED"], after: "next", summary: false,
    });
    expect(github.list).not.toHaveBeenCalled();
    github.graphql.mockResolvedValueOnce(page(2, "MERGED", "next")).mockResolvedValueOnce(page(1, "CLOSED", null));
    const mobile = await asUser.action(api.github.listReviewBatch, { repoId: ids.repoId, state: "closed", full: true });
    expect(mobile).toEqual({ rows, next: null });
  }, TIMEOUT_MS);

  test("review list checks access before requesting GitHub data", async () => {
    const { ids, asUser } = await fixture();
    await expect(asUser.action(api.github.listPullRequests, {
      repoId: ids.strangerRepoId, state: "open",
    })).rejects.toThrow();
    expect(github.graphql).not.toHaveBeenCalled();
    expect(github.list).not.toHaveBeenCalled();
  }, TIMEOUT_MS);

  test("streams REST fallback pages without retrying GraphQL", async () => {
    const { ids, asUser } = await fixture();
    github.graphql.mockRejectedValueOnce(new Error("Unavailable"));
    github.list.mockResolvedValueOnce({
      data: Array.from({ length: 100 }, (_, number) => ({
        number: number + 1, title: "PR", state: "open", body: "Summary",
        head: { ref: "branch" }, base: { ref: "main" },
        updated_at: "2026-12-20", created_at: "2026-12-20", html_url: "https://example.org",
      })),
    }).mockResolvedValueOnce({ data: [] });
    const first = await asUser.action(api.github.listReviewBatch, { repoId: ids.repoId, state: "open" });
    expect(first.rows[0]?.summary?.body).toBe("Summary");
    expect(github.list).toHaveBeenCalledTimes(1);
    if (!first.next) throw new Error("Missing REST cursor");
    const rest = await asUser.action(api.github.listReviewBatch, {
      repoId: ids.repoId, state: "open", after: first.next,
    });
    expect(rest.next).toBeNull();
    expect(github.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    expect(github.graphql).toHaveBeenCalledTimes(1);
  });

  test(
    "lists the repo's pull requests, recently updated first, in the row shape",
    async () => {
      const { ids, asUser } = await fixture();
      github.graphql.mockRejectedValueOnce(new Error("GraphQL unavailable"));
      github.list.mockResolvedValue({
        data: [
          {
            number: 12,
            title: "Add widgets",
            state: "open",
            draft: true,
            user: { login: "octocat" },
            updated_at: "2026-11-10T10:00:00Z",
            created_at: "2026-11-09T10:00:00Z",
            html_url: "https://github.com/acme/widgets/pull/12",
          },
        ],
      });

      const rows = await asUser.action(api.github.listPullRequests, { repoId: ids.repoId, state: "closed" });

      expect(github.list).toHaveBeenCalledWith(
        expect.objectContaining({ owner: "acme", repo: "widgets", state: "closed", sort: "updated", direction: "desc" }),
      );
      expect(rows).toEqual([
        {
          number: 12,
          title: "Add widgets",
          state: "open",
          draft: true,
          authorLogin: "octocat",
          updatedAt: "2026-11-10T10:00:00Z",
          createdAt: "2026-11-09T10:00:00Z",
          htmlUrl: "https://github.com/acme/widgets/pull/12",
        },
      ]);
    },
    TIMEOUT_MS,
  );

  test(
    "an approval with no summary and no line comments sends neither",
    async () => {
      const { ids, asUser } = await fixture();
      github.createReview.mockResolvedValue({
        data: { id: 7, html_url: "https://github.com/acme/widgets/pull/12#pullrequestreview-7", state: "APPROVED" },
      });

      const result = await asUser.action(api.github.submitPrReview, {
        repoId: ids.repoId,
        prNumber: 12,
        headSha: SEEN_SHA,
        event: "APPROVE",
        body: "  ",
        comments: [],
      });

      expect(github.createReview).toHaveBeenCalledWith({
        owner: "acme",
        repo: "widgets",
        pull_number: 12,
        commit_id: SEEN_SHA,
        event: "APPROVE",
        body: undefined,
        comments: undefined,
      });
      expect(result).toEqual({
        reviewId: 7,
        htmlUrl: "https://github.com/acme/widgets/pull/12#pullrequestreview-7",
        state: "APPROVED",
      });
    },
    TIMEOUT_MS,
  );

  test(
    "a changes-requested review carries its trimmed summary",
    async () => {
      const { ids, asUser } = await fixture();
      github.createReview.mockResolvedValue({ data: { id: 8, html_url: "https://example.test/r/8", state: "CHANGES_REQUESTED" } });

      await asUser.action(api.github.submitPrReview, {
        repoId: ids.repoId,
        prNumber: 12,
        headSha: SEEN_SHA,
        event: "REQUEST_CHANGES",
        body: "  Rename the helper.\n",
        comments: [],
      });

      expect(github.createReview).toHaveBeenCalledWith(
        expect.objectContaining({ event: "REQUEST_CHANGES", body: "Rename the helper." }),
      );
    },
    TIMEOUT_MS,
  );

  test(
    "a conversation comment is trimmed, and an empty one never reaches GitHub",
    async () => {
      const { ids, asUser } = await fixture();
      github.createComment.mockResolvedValue({ data: { id: 9, html_url: "https://example.test/c/9" } });

      const posted = await asUser.action(api.github.addPrComment, { repoId: ids.repoId, prNumber: 12, body: " Looks good \n" });
      expect(posted).toEqual({ id: 9, htmlUrl: "https://example.test/c/9" });
      expect(github.createComment).toHaveBeenCalledWith({ owner: "acme", repo: "widgets", issue_number: 12, body: "Looks good" });

      github.createComment.mockClear();
      await expect(asUser.action(api.github.addPrComment, { repoId: ids.repoId, prNumber: 12, body: "   " })).rejects.toThrow(
        "Comment cannot be empty",
      );
      expect(github.createComment).not.toHaveBeenCalled();
    },
    TIMEOUT_MS,
  );

  test(
    "a merge sends the chosen method and returns GitHub's message",
    async () => {
      const { ids, asUser } = await fixture();
      github.merge.mockResolvedValue({ data: { merged: true, sha: "abc123", message: "Pull Request successfully merged" } });

      const result = await asUser.action(api.github.mergePullRequest, { repoId: ids.repoId, prNumber: 12, headSha: SEEN_SHA, method: "rebase" });

      expect(github.merge).toHaveBeenCalledWith({ owner: "acme", repo: "widgets", pull_number: 12, sha: SEEN_SHA, merge_method: "rebase" });
      expect(result).toEqual({ merged: true, sha: "abc123", message: "Pull Request successfully merged" });
    },
    TIMEOUT_MS,
  );

  test(
    "a range comment sends its start line and side; a one-line comment sends neither",
    async () => {
      const { ids, asUser } = await fixture();
      github.createReview.mockResolvedValue({ data: { id: 10, html_url: "https://example.test/r/10", state: "COMMENTED" } });

      await asUser.action(api.github.submitPrReview, {
        repoId: ids.repoId,
        prNumber: 12,
        headSha: SEEN_SHA,
        event: "COMMENT",
        body: "",
        comments: [
          { path: "src/a.ts", body: "Split these", line: 14, side: "RIGHT", startLine: 10, startSide: "LEFT" },
          { path: "src/a.ts", body: "Typo", line: 20, side: "RIGHT", startLine: null, startSide: null },
        ],
      });

      expect(github.createReview).toHaveBeenCalledWith(
        expect.objectContaining({
          comments: [
            { path: "src/a.ts", body: "Split these", line: 14, side: "RIGHT", start_line: 10, start_side: "LEFT" },
            { path: "src/a.ts", body: "Typo", line: 20, side: "RIGHT", start_line: undefined, start_side: undefined },
          ],
        }),
      );
    },
    TIMEOUT_MS,
  );

  test(
    "close, reopen, rename and a new description each patch only their own field",
    async () => {
      const { ids, asUser } = await fixture();
      github.update.mockResolvedValue({ data: { title: "Add widgets", body: "Body" } });
      const target = { owner: "acme", repo: "widgets", pull_number: 12 };

      await asUser.action(api.github.updatePullRequest, { repoId: ids.repoId, prNumber: 12, state: "closed" });
      await asUser.action(api.github.updatePullRequest, { repoId: ids.repoId, prNumber: 12, state: "open" });
      const renamed = await asUser.action(api.github.updatePullRequest, { repoId: ids.repoId, prNumber: 12, title: "  Add widgets " });
      await asUser.action(api.github.updatePullRequest, { repoId: ids.repoId, prNumber: 12, body: "" });

      expect(github.update.mock.calls).toEqual([
        [{ ...target, state: "closed" }],
        [{ ...target, state: "open" }],
        [{ ...target, title: "Add widgets" }],
        [{ ...target, body: "" }],
      ]);
      expect(renamed).toEqual({ title: "Add widgets", body: "Body" });

      github.update.mockClear();
      await expect(asUser.action(api.github.updatePullRequest, { repoId: ids.repoId, prNumber: 12, title: "  " })).rejects.toThrow(
        "Title cannot be empty",
      );
      expect(github.update).not.toHaveBeenCalled();
    },
    TIMEOUT_MS,
  );

  test(
    "reviewers, assignees and labels change one at a time, from the candidates list",
    async () => {
      const { ids, asUser } = await fixture();
      github.listCollaborators.mockResolvedValue({ data: [{ login: "octocat", avatar_url: "https://example.test/o.png" }, { login: "hubot" }] });
      github.listLabelsForRepo.mockResolvedValue({ data: [{ name: "bug", color: "d73a4a", description: null }, { name: "docs" }] });
      expect(await asUser.action(api.github.listPullRequestCandidates, { repoId: ids.repoId })).toEqual({
        users: [
          { login: "octocat", avatarUrl: "https://example.test/o.png" },
          { login: "hubot", avatarUrl: null },
        ],
        labels: [
          { name: "bug", color: "d73a4a", description: null },
          { name: "docs", color: "cccccc", description: null },
        ],
      });

      const change = (field: "reviewers" | "assignees" | "labels", value: string, selected: boolean) =>
        asUser.action(api.github.setPullRequestMeta, { repoId: ids.repoId, prNumber: 12, field, value, selected });
      const pull = { owner: "acme", repo: "widgets", pull_number: 12 };
      const issue = { owner: "acme", repo: "widgets", issue_number: 12 };
      await change("reviewers", "monalisa", true);
      expect(github.requestReviewers).toHaveBeenCalledWith({ ...pull, reviewers: ["monalisa"] });
      await change("reviewers", "octocat", false);
      expect(github.removeRequestedReviewers).toHaveBeenCalledWith({ ...pull, reviewers: ["octocat"] });
      await change("assignees", "hubot", true);
      expect(github.addAssignees).toHaveBeenCalledWith({ ...issue, assignees: ["hubot"] });
      await change("assignees", "octocat", false);
      expect(github.removeAssignees).toHaveBeenCalledWith({ ...issue, assignees: ["octocat"] });
      await change("labels", "bug", true);
      expect(github.addLabels).toHaveBeenCalledWith({ ...issue, labels: ["bug"] });
      await change("labels", "docs", false);
      expect(github.removeLabel).toHaveBeenCalledWith({ ...issue, name: "docs" });
    },
    TIMEOUT_MS,
  );

  test(
    "a caller without the repo is refused before anything is sent",
    async () => {
      const { ids, asUser } = await fixture();
      const repoId = ids.strangerRepoId;

      await expect(
        asUser.action(api.github.submitPrReview, { repoId, prNumber: 1, headSha: SEEN_SHA, event: "APPROVE", body: "", comments: [] }),
      ).rejects.toThrow("Not authorized");
      await expect(asUser.action(api.github.addPrComment, { repoId, prNumber: 1, body: "Hi" })).rejects.toThrow("Not authorized");
      await expect(asUser.action(api.github.mergePullRequest, { repoId, prNumber: 1, headSha: SEEN_SHA, method: "squash" })).rejects.toThrow(
        "Not authorized",
      );
      await expect(asUser.action(api.github.updatePullRequest, { repoId, prNumber: 1, state: "closed" })).rejects.toThrow(
        "Not authorized",
      );
      await expect(asUser.action(api.github.setPullRequestMeta, { repoId, prNumber: 1, field: "labels", value: "bug", selected: true })).rejects.toThrow(
        "Not authorized",
      );
      expect(github.createReview).not.toHaveBeenCalled();
      expect(github.createComment).not.toHaveBeenCalled();
      expect(github.merge).not.toHaveBeenCalled();
      expect(github.update).not.toHaveBeenCalled();
      expect(github.addLabels).not.toHaveBeenCalled();
    },
    TIMEOUT_MS,
  );

  test("a merge and a review act on the commit the person saw, not on a later push", async () => {
    const { ids, asUser } = await fixture();
    const pushedSha = "b".repeat(40);
    github.merge.mockImplementation(async (params: { sha?: string }) => {
      if (params.sha !== undefined && params.sha !== pushedSha) throw new Error("Head branch was modified.");
      return { data: { merged: true, sha: pushedSha, message: "Merged" } };
    });
    github.createReview.mockResolvedValue({ data: { id: 9, html_url: "https://example.test/r/9", state: "APPROVED" } });
    const target = { repoId: ids.repoId, prNumber: 12, headSha: SEEN_SHA };

    await expect(asUser.action(api.github.mergePullRequest, { ...target, method: "squash" })).rejects.toThrow("Head branch was modified.");
    await asUser.action(api.github.submitPrReview, { ...target, event: "APPROVE", body: "", comments: [] });
    expect(github.createReview).toHaveBeenCalledWith(expect.objectContaining({ commit_id: SEEN_SHA }));
  }, TIMEOUT_MS);

  test("a merged pull request does not read as open from the cache", async () => {
    const { ids, asUser } = await fixture();
    let merged = false;
    github.get.mockImplementation(async () => ({
      data: {
        number: 12, title: "Fix", merged, state: merged ? "closed" : "open", draft: false, user: null,
        html_url: "https://example.test/pull/12", updated_at: "2026-12-24T00:00:00Z", additions: 1, deletions: 0, changed_files: 1,
      },
    }));
    github.merge.mockImplementation(async () => {
      merged = true;
      return { data: { merged: true, sha: SEEN_SHA, message: "Merged" } };
    });
    const target = { repoId: ids.repoId, prNumber: 12 };

    expect((await asUser.action(api.github.getPullRequestHeader, target)).status).toBe("open");
    await asUser.action(api.github.mergePullRequest, { ...target, headSha: SEEN_SHA, method: "squash" });
    expect((await asUser.action(api.github.getPullRequestHeader, target)).status).toBe("merged");
  }, TIMEOUT_MS);
});
