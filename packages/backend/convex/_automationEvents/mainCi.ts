export interface CommitCheck {
  name: string;
  status: string;
  conclusion: string | null;
}

export interface CommitChecks {
  sha: string;
  checks: ReadonlyArray<CommitCheck>;
}

/**
 * `repeated`: a failing check also failed on the last commit before this one
 * that has a result for it, so it is not a one-off.
 */
export type BranchCi =
  | { kind: "green" }
  | {
      kind: "red";
      sha: string;
      failedChecks: string[];
      repeated: boolean;
      newerRunning: boolean;
    };

export const FAILED_CONCLUSIONS = new Set([
  "failure",
  "timed_out",
  "startup_failure",
]);

function failedNames({ checks }: CommitChecks): string[] {
  const names = checks
    .filter(
      ({ conclusion }) =>
        conclusion !== null && FAILED_CONCLUSIONS.has(conclusion),
    )
    .map(({ name }) => name);
  return [...new Set(names)];
}

function passed({ checks }: CommitChecks, name: string): boolean {
  const runs = checks.filter((check) => check.name === name);
  return (
    runs.length > 0 && runs.every(({ conclusion }) => conclusion === "success")
  );
}

/**
 * The state of a branch from its newest commits, newest first. A busy branch
 * seldom has a finished run on its head, and a newer run can be cancelled, so
 * each check counts by its newest commit that passed or failed it.
 */
export function judgeBranchCi(commits: ReadonlyArray<CommitChecks>): BranchCi {
  const index = commits.findIndex((commit) => failedNames(commit).length > 0);
  if (index === -1) return { kind: "green" };
  const newer = commits.slice(0, index);
  const older = commits.slice(index + 1);
  const failedChecks = failedNames(commits[index]).filter(
    (name) => !newer.some((commit) => passed(commit, name)),
  );
  if (failedChecks.length === 0) return { kind: "green" };
  return {
    kind: "red",
    sha: commits[index].sha,
    failedChecks,
    repeated: failedChecks.some((name) => {
      const last = older.find(
        (commit) => passed(commit, name) || failedNames(commit).includes(name),
      );
      return last !== undefined && failedNames(last).includes(name);
    }),
    newerRunning: newer.some(({ checks }) =>
      checks.some(({ status }) => status !== "completed"),
    ),
  };
}
