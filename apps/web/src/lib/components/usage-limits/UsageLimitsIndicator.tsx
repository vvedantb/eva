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
import { chipSummary, currentUsageEntries, snapshotsOf } from "@eva/shared/usageLimits";
import { USAGE_TONE_TEXT_CLASS } from "./toneClasses";
import { UsageBar } from "./UsageBar";
import { UsageLimitsDetails } from "./UsageLimitsDetails";
import { useQuantizedNow } from "@/lib/hooks/useQuantizedNow";
import { useRefreshUsage } from "./useRefreshUsage";

export function UsageLimitsIndicator() {
  const hideUsageDetails = useSimpleViewPart("usageDetails");
  const now = useQuantizedNow(60_000);
  const entries = currentUsageEntries(
    useHeldQuery(api.usageLimits.getForViewer, hideUsageDetails ? "skip" : {}, "rail"),
    now,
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
        className="w-72 overflow-hidden p-0 sm:w-auto sm:min-w-72 sm:max-w-(--radix-popover-content-available-width) sm:overflow-x-auto"
      >
        <UsageLimitsDetails entries={entries} now={now} refreshing={pending} />
      </PopoverContent>
    </Popover>
  );
}
