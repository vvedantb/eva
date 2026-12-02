import { formatDurationMs } from "./utils/duration";

/** One app's seeded capture in a snapshot build (`repoSnapshots.listBuilds`). */
export type SeededAppResult = {
  status?: "running" | "seeded" | "fallback";
  seededSnapshotName: string | null;
};

type SnapshotBuild = {
  status: "running" | "success" | "error";
  startedAt: number;
  completedAt?: number;
  seededApps?: ReadonlyArray<SeededAppResult>;
};

/** A seeded app counts as captured when its status says so, else when it has a snapshot name (older builds). */
export function isSeededEntry(app: SeededAppResult): boolean {
  return app.status ? app.status === "seeded" : app.seededSnapshotName !== null;
}

/**
 * The Snapshots Status tab's state (web `SnapshotStatusTab`, phone Snapshots):
 * the newest build, whether it or its seeding still runs, the shared seeded
 * snapshot name, and whether the base Image is ready.
 */
export function snapshotBuildStatus<Build extends SnapshotBuild>(
  snapshot: { baseSnapshotId?: string },
  builds: ReadonlyArray<Build> | undefined,
  seededApps: ReadonlyArray<{ seededSnapshotName: string | null }> | undefined,
) {
  const lastBuild = builds && builds.length > 0 ? builds[0] : null;
  const isRunning = lastBuild?.status === "running";
  const isSeeding = (lastBuild?.seededApps ?? []).some((app) => app.status === "running");
  return {
    isRunning,
    lastBuild,
    isSeeding,
    sharedSeededSnapshotName: seededApps?.find((app) => app.seededSnapshotName !== null)?.seededSnapshotName ?? null,
    hasSeedableApps: (seededApps?.length ?? 0) > 0,
    activeBaseSnapshotId: snapshot.baseSnapshotId ?? null,
    baseImageReady: lastBuild?.status === "success" && !isRunning && !isSeeding,
  };
}

/** A build's run time, "Running..." while it runs, else "-". */
export function formatBuildDuration(build: SnapshotBuild): string {
  if (build.completedAt) return formatDurationMs(build.completedAt - build.startedAt);
  return build.status === "running" ? "Running..." : "-";
}
