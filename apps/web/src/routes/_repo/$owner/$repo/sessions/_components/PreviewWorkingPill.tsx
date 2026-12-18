import { cn, Spinner } from "@vvedantb/ui";
import { PREVIEW_EVA_WORKING_LABEL } from "@eva/shared";

/**
 * The pill at the top left of the preview while Eva works, so the person knows
 * the app may change under them. Always mounted so it fades out as well as in;
 * it never takes clicks. Uses the preview's own loader (`Spinner`).
 */
export function PreviewWorkingPill({ working }: { working: boolean }) {
  return (
    <div
      role="status"
      aria-hidden={!working}
      className={cn(
        "pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-2 rounded-full bg-surface-secondary px-3 py-1.5 text-xs text-muted-foreground shadow-sm transition-opacity duration-200 motion-reduce:transition-none",
        working ? "opacity-100" : "opacity-0",
      )}
    >
      <Spinner size="sm" decorative />
      {PREVIEW_EVA_WORKING_LABEL}
    </div>
  );
}
