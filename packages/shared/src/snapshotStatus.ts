import { formatDurationMs } from "./utils/duration";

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

export function isSeededEntry(app: SeededAppResult): boolean {
  return app.status ? app.status === "seeded" : app.seededSnapshotName !== null;
}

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

export function formatBuildDuration(build: SnapshotBuild): string {
  if (build.completedAt) return formatDurationMs(build.completedAt - build.startedAt);
  return build.status === "running" ? "Running..." : "-";
}
