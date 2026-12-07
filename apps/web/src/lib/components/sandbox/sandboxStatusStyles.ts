import type { SandboxDisplayStatus } from "@eva/shared";

export {
  projectSandboxDisplayStatus,
  sandboxDisplayStatus,
  showsSandboxStatusDot,
  type SandboxDisplayStatus,
  type SandboxStatus,
} from "@eva/shared";

export const SANDBOX_STATUS_STYLES: Record<
  SandboxDisplayStatus,
  { dot: string; label: string }
> = {
  active: {
    dot: "bg-emerald-500",
    label: "Awake",
  },
  starting: {
    dot: "bg-amber-400",
    label: "Waking up",
  },
  stopping: {
    dot: "bg-amber-400",
    label: "Going to sleep",
  },
  closed: {
    dot: "bg-muted-foreground/40",
    label: "Asleep",
  },
  error: {
    dot: "bg-destructive",
    label: "Couldn't wake up",
  },
};

