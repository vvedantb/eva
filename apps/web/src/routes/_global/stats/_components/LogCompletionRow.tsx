import dayjs from "@eva/shared/dates";
import { formatDurationMsShort } from "@eva/shared/duration";
import { formatCost, labelFor, usageOf, type LogCostFields } from "../_utils";
import { SettingsToggleRow } from "@vvedantb/ui";

interface LogCompletionRowProps {
  log: LogCostFields & { entityTitle: string; createdAt: number };
  showType: boolean;
}

/** One completion inside a runs list section: title, quiet meta, cost. */
export function LogCompletionRow({ log, showType }: LogCompletionRowProps) {
  const usage = usageOf(log);
  const meta: string[] = [];
  if (showType) meta.push(labelFor(log.entityType));
  if (usage.model !== "-") meta.push(usage.model);
  if (usage.durationMs > 0) meta.push(formatDurationMsShort(usage.durationMs));
  meta.push(dayjs(log.createdAt).format("D MMM, HH:mm"));

  return (
    <SettingsToggleRow
      title={log.entityTitle}
      description={meta.join(" · ")}
      action={
        <span className="text-sm tabular-nums text-muted-foreground">
          {formatCost(usage.costUsd)}
        </span>
      }
    />
  );
}
