import {
  experimental_streamedQuery as streamedQuery,
  queryOptions,
  skipToken,
  type DataTag,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import type { api, Id } from "@eva/backend";
import {
  buildDiffFileEntries,
  readableServerError,
  type DiffFileEntry,
} from "@eva/shared";

export type PrRunner<T> = (args: {
  repoId: Id<"githubRepos">;
  prNumber: number;
  force?: boolean;
}) => Promise<T>;

type PrDiffPayload = FunctionReturnType<typeof api.github.getPrDiff>;
type PrOverviewPayload = FunctionReturnType<
  typeof api.github.getPullRequestOverview
>;
type PrHeaderPayload = FunctionReturnType<
  typeof api.github.getPullRequestHeader
>;
export type PrCommitsData = FunctionReturnType<
  typeof api.github.getPullRequestCommits
>;

export type PrCommitsRunner = (args: {
  repoId: Id<"githubRepos">;
  prNumber: number;
}) => Promise<PrCommitsData>;

export interface PrDiffData {
  readonly entries: readonly DiffFileEntry[];
  readonly truncated: boolean;
  readonly baseSha: string;
  readonly headSha: string;
  readonly repoUrl: string;
  readonly workBranch: string | null;
}

export function toPrDiffData(payload: PrDiffPayload): PrDiffData {
  return {
    entries: buildDiffFileEntries(payload.diff),
    truncated: payload.truncated,
    baseSha: payload.baseSha,
    headSha: payload.headSha,
    repoUrl: payload.repoUrl,
    workBranch: payload.workBranch,
  };
}

/**
 * Stores a newer result than the one the query is still fetching. The running
 * fetch is dropped first, or its older answer would land on top.
 */
export async function putNewerResult<TData>(
  client: QueryClient,
  queryKey: DataTag<QueryKey, TData, Error>,
  update: (previous: TData | undefined) => TData | undefined,
): Promise<void> {
  if (client.getQueryData(queryKey) !== undefined) {
    await client.cancelQueries({ queryKey, exact: true });
  }
  client.setQueryData<TData>(queryKey, update);
}

type ReviewBatch = FunctionReturnType<typeof api.github.listReviewBatch>;
type ReviewBatchArgs = FunctionArgs<typeof api.github.listReviewBatch>;

export function prListQuery(
  run: (args: ReviewBatchArgs) => Promise<ReviewBatch>,
  repoId: Id<"githubRepos">,
  state: ReviewBatchArgs["state"],
) {
  return queryOptions({
    queryKey: ["pr", "list", repoId, state],
    queryFn: streamedQuery<ReviewBatch["rows"], ReviewBatch["rows"]>({
      refetchMode: "replace",
      initialValue: [],
      reducer: (rows, batch) => {
        if (!rows.length) return batch;
        const seen = new Set(rows.map((row) => row.number));
        return rows.concat(batch.filter((row) => !seen.has(row.number)));
      },
      streamFn: async function* ({ signal }) {
        const first = await run({ repoId, state });
        yield first.rows;
        if (first.next && !signal.aborted) {
          const remaining = await run({ repoId, state, after: first.next });
          yield remaining.rows;
        }
      },
    }),
  });
}

export function prDiffQuery(
  run: PrRunner<PrDiffPayload>,
  repoId: Id<"githubRepos">,
  prNumber: number | undefined,
) {
  return queryOptions({
    queryKey: ["pr", "diff", repoId, prNumber] as const,
    queryFn:
      prNumber === undefined
        ? skipToken
        : () => run({ repoId, prNumber }).then(toPrDiffData),
  });
}

export function prOverviewQuery(
  run: PrRunner<PrOverviewPayload>,
  repoId: Id<"githubRepos">,
  prNumber: number | undefined,
) {
  return queryOptions({
    queryKey: ["pr", "overview", repoId, prNumber] as const,
    queryFn:
      prNumber === undefined ? skipToken : () => run({ repoId, prNumber }),
  });
}

export function prHeaderQuery(
  run: PrRunner<PrHeaderPayload>,
  repoId: Id<"githubRepos">,
  prNumber: number | undefined,
) {
  return queryOptions({
    queryKey: ["pr", "header", repoId, prNumber] as const,
    queryFn:
      prNumber === undefined ? skipToken : () => run({ repoId, prNumber }),
  });
}

export function prCommitsQuery(
  run: PrCommitsRunner,
  repoId: Id<"githubRepos">,
  prNumber: number,
) {
  return queryOptions({
    queryKey: ["pr", "commits", repoId, prNumber] as const,
    queryFn: () => run({ repoId, prNumber }),
  });
}

type CommitDiffPayload = FunctionReturnType<typeof api.github.getCommitDiff>;

export type CommitDiffRunner = (args: {
  repoId: Id<"githubRepos">;
  sha: string;
}) => Promise<CommitDiffPayload>;

export interface CommitDiffData {
  readonly entries: readonly DiffFileEntry[];
  readonly truncated: boolean;
  readonly message: string;
  readonly additions: number;
  readonly deletions: number;
  readonly changedFiles: number;
}

export function commitDiffQuery(
  run: CommitDiffRunner,
  repoId: Id<"githubRepos">,
  sha: string,
) {
  return queryOptions({
    queryKey: ["commit", "diff", repoId, sha] as const,
    queryFn: (): Promise<CommitDiffData> =>
      run({ repoId, sha }).then((payload) => ({
        entries: buildDiffFileEntries(payload.diff),
        truncated: payload.truncated,
        message: payload.message,
        additions: payload.additions,
        deletions: payload.deletions,
        changedFiles: payload.changedFiles,
      })),
    staleTime: Infinity,
  });
}

type CompareDiffPayload = FunctionReturnType<typeof api.github.getCompareDiff>;

export type CompareDiffRunner = (args: {
  repoId: Id<"githubRepos">;
  baseSha: string;
  headSha: string;
}) => Promise<CompareDiffPayload>;

export interface CompareDiffData {
  readonly entries: readonly DiffFileEntry[];
  readonly truncated: boolean;
  readonly unavailable: boolean;
}

export function compareDiffQuery(
  run: CompareDiffRunner,
  repoId: Id<"githubRepos">,
  baseSha: string,
  headSha: string,
) {
  return queryOptions({
    queryKey: ["compare", "diff", repoId, baseSha, headSha] as const,
    queryFn: (): Promise<CompareDiffData> =>
      run({ repoId, baseSha, headSha }).then((payload) => ({
        entries: buildDiffFileEntries(payload.diff),
        truncated: payload.truncated,
        unavailable: payload.unavailable,
      })),
    staleTime: Infinity,
  });
}

export function prErrorMessage(error: Error | null, fallback: string): string {
  return error === null ? fallback : readableServerError(error, fallback);
}

export function prefetchPrReview(
  client: QueryClient,
  overview: PrRunner<PrOverviewPayload>,
  repoId: Id<"githubRepos">,
  prNumber: number,
): void {
  void client.prefetchQuery(prOverviewQuery(overview, repoId, prNumber));
}
