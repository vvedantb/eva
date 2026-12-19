import type { EntityTarget } from "./entityRef";

interface PreviewSandbox {
  status: string;
  sandboxId: string | null;
  devPort: number | null;
}

/**
 * Points a project target at its preview session's sandbox, the one the
 * Preview tab uses (`projects.getPreviewUrl`). No preview session yet means no
 * sandbox: the coordinator's own sandbox must never stand in for it.
 */
export function applyProjectPreviewSandbox(
  target: EntityTarget,
  sandbox: PreviewSandbox | null,
): EntityTarget {
  return {
    ...target,
    sandboxStatus: sandbox?.status ?? "closed",
    sandboxId: sandbox?.sandboxId ?? undefined,
    devPort: sandbox?.devPort ?? target.devPort,
  };
}
