import type { Doc } from "../_generated/dataModel";

/**
 * A snapshot build runs, then ends as success or error (a cancel or a timeout
 * is an error with a reason). Success and error are final: no later write from
 * the build's workflow may land on the build, the repo or the config.
 */
export type SnapshotBuildStatus = Doc<"snapshotBuilds">["status"];

export const STALE_BUILD_MS = 30 * 60 * 1000;

export function canFinishBuild(from: SnapshotBuildStatus): boolean {
  return from === "running";
}

/** Side effects of a build (logs, seeded apps, snapshot ids) need it running. */
export function buildAcceptsWrites(
  build: Pick<Doc<"snapshotBuilds">, "status"> | null,
): boolean {
  return build !== null && build.status === "running";
}

export function isBuildStale(
  build: Pick<Doc<"snapshotBuilds">, "status" | "startedAt">,
  now: number,
): boolean {
  return build.status === "running" && now - build.startedAt > STALE_BUILD_MS;
}
