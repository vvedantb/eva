import type { EstimateBar } from "@eva/shared/projectLedger";
import { cn } from "@vvedantb/ui";

const FILL_CLASS =
  "absolute inset-0 origin-left transition-transform duration-[var(--motion-base)]";

export function ProjectEstimateBar({ bar }: { bar: EstimateBar }) {
  if (bar.kind === "none") return null;
  return (
    <section aria-label="Time estimate" className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span
          className={cn(
            "font-medium",
            bar.kind === "overdue" ? "text-warning" : "text-foreground",
          )}
        >
          {bar.label}
        </span>
        {bar.kind === "done" ? null : (
          <span className="tabular-nums text-muted-foreground">
            Estimated finish: {bar.finish}
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label="Time passed against the estimate"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={
          bar.kind === "running" ? Math.round(bar.elapsedRatio * 100) : 100
        }
        aria-valuetext={bar.label}
        className="relative h-1.5 overflow-hidden rounded-full bg-secondary"
      >
        {bar.kind === "running" ? (
          <>
            <div
              className="absolute inset-y-0 right-0 bg-status-done-bar/30"
              style={{ left: `${bar.earliestRatio * 100}%` }}
            />
            <div
              className={cn(FILL_CLASS, "bg-status-done-bar")}
              style={{ transform: `scaleX(${bar.elapsedRatio})` }}
            />
          </>
        ) : (
          <div
            className={cn(
              FILL_CLASS,
              bar.kind === "done" ? "bg-status-done-bar" : "bg-warning",
            )}
          />
        )}
      </div>
    </section>
  );
}
