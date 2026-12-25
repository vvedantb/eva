import { Suspense } from "react";
import type { Doc } from "@eva/backend";
import { runVideoScenes } from "@eva/shared/automationRunVideo";
import { lazyWithPreload } from "@/lib/lazyWithPreload";

const RunVideoPlayer = lazyWithPreload(() =>
  import("./RunVideoPlayer").then((module) => module.RunVideoPlayer),
);

export function RunVideo({
  title,
  run,
}: {
  title: string;
  run: Doc<"automationRuns">;
}) {
  const scenes = runVideoScenes(title, run);
  if (scenes === null) return null;
  return (
    <div className="aspect-video w-full max-w-2xl overflow-hidden rounded-surface bg-surface-secondary">
      <Suspense fallback={null}>
        <RunVideoPlayer scenes={scenes} />
      </Suspense>
    </div>
  );
}
