import {
  emptyAccountUsageCopy,
  providerHeading,
  reportedWindows,
  snapshotOf,
  type UsageAccountEntry,
} from "@eva/shared/usageLimits";
import { UsageWindowRow } from "./UsageWindowRow";
import { ListEnter } from "@vvedantb/ui";

interface UsageProviderSectionProps {
  entry: UsageAccountEntry;
  now: number;
}

export function UsageProviderSection({
  entry,
  now,
}: UsageProviderSectionProps) {
  const snapshot = snapshotOf(entry);
  const windows = snapshot === undefined ? [] : reportedWindows(snapshot, now);

  return (
    <div className="space-y-2 p-3">
      <p className="font-medium text-xs">
        {snapshot === undefined ? "Claude" : providerHeading(snapshot)}
        <span className="font-normal text-muted-foreground">
          {` · ${entry.accountLabel}`}
        </span>
      </p>
      {windows.length > 0 ? (
        <div className="space-y-2.5">
          {windows.map((usageWindow, index) => (
            <ListEnter key={usageWindow.key} index={index} fast>
              <UsageWindowRow usageWindow={usageWindow} now={now} />
            </ListEnter>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground text-xs">
          {emptyAccountUsageCopy(snapshot === undefined ? [] : [snapshot], now)}
        </p>
      )}
    </div>
  );
}
