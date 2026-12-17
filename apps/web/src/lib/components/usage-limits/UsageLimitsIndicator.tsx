import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useHeldQuery } from "@/lib/hooks/useHeldQuery";
import { api } from "@eva/backend";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  Sidebar,
  useCountUpDisplay,
} from "@vvedantb/ui";
import { chipSummary, snapshotsOf } from "@eva/shared/usageLimits";
import { USAGE_TONE_TEXT_CLASS } from "./toneClasses";
import { UsageBar } from "./UsageBar";
import { UsageLimitsDetails } from "./UsageLimitsDetails";
import { useQuantizedNow } from "@/lib/hooks/useQuantizedNow";
import { useRefreshUsage } from "./useRefreshUsage";

/**
 * The one plan-usage control, in the app rail.
 *
 * - Tile: the tightest window across every Claude credential the viewer can
 *   run on (personal accounts and each team's shared token).
 * - Popover: every credential, one section each. Opening it refreshes every
 *   reading; there is no manual refresh button.
 *
 * Hidden in simple view, and when the viewer has no Claude credential. While
 * the reading loads, an invisible tile keeps its place so the rail does not
 * grow under the viewer.
 */
export function UsageLimitsIndicator() {
  const hideUsageDetails = useSimpleViewPart("usageDetails");
  const now = useQuantizedNow(60_000);
  const entries = useHeldQuery(
    api.usageLimits.getForViewer,
    hideUsageDetails ? "skip" : { now },
    "rail",
  );
  const summary =
    entries === undefined ? undefined : chipSummary(snapshotsOf(entries), now);
  const label = useCountUpDisplay(summary?.label ?? "—");
  const { refresh, pending } = useRefreshUsage();

  if (hideUsageDetails || entries?.length === 0) {
    return null;
  }

  const meter = (
    <span className="flex flex-col items-center gap-1">
      <span
        className={`font-medium text-2xs tabular-nums ${USAGE_TONE_TEXT_CLASS[summary?.tone ?? "neutral"]}`}
      >
        {label}
      </span>
      <UsageBar
        utilization={summary?.utilization ?? 0}
        tone={summary?.tone ?? "neutral"}
        className="w-6 shrink-0"
      />
    </span>
  );

  if (entries === undefined) {
    return (
      <Sidebar.RailItem
        label="Plan usage"
        showTooltip={false}
        disabled
        aria-hidden
        tabIndex={-1}
        className="invisible"
      >
        {meter}
      </Sidebar.RailItem>
    );
  }

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) void refresh();
      }}
    >
      <PopoverTrigger asChild>
        <Sidebar.RailItem label="Plan usage">{meter}</Sidebar.RailItem>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="end"
        className="w-72 overflow-hidden p-0"
      >
        <UsageLimitsDetails entries={entries} now={now} refreshing={pending} />
      </PopoverContent>
    </Popover>
  );
}
