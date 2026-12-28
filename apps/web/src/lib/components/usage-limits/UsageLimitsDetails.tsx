import { compactRelativeTime } from "@eva/shared/dates";
import {
  newestCapturedAt,
  snapshotsOf,
  type UsageAccountEntry,
} from "@eva/shared/usageLimits";
import { UsageProviderSection } from "./UsageProviderSection";
import { ListEnter, Spinner } from "@vvedantb/ui";

interface UsageLimitsDetailsProps {
  entries: readonly UsageAccountEntry[];
  now: number;
  refreshing: boolean;
}

function teamColumns(
  entries: readonly UsageAccountEntry[],
): UsageAccountEntry[][] {
  const accounts = entries.filter((e) => e.providerAccountId !== undefined);
  const [firstTeam, ...otherTeams] = entries.filter(
    (e) => e.providerAccountId === undefined,
  );
  return [
    firstTeam === undefined ? accounts : [...accounts, firstTeam],
    ...otherTeams.map((team) => [team]),
  ];
}

export function UsageLimitsDetails({
  entries,
  now,
  refreshing,
}: UsageLimitsDetailsProps) {
  const capturedAt = newestCapturedAt(snapshotsOf(entries));

  if (entries.length === 0) {
    return (
      <div className="space-y-1 p-3">
        <p className="font-medium text-xs">Plan usage</p>
        <p className="text-muted-foreground text-xs">
          No Claude accounts connected. Connect one in Settings to see plan
          usage.
        </p>
      </div>
    );
  }

  return (
    <div className="divide-y">
      <div className="flex items-center justify-between gap-2 py-1.5 pr-1.5 pl-3">
        <p className="font-medium text-xs">Plan usage</p>
        <span
          className="flex size-8 items-center justify-center"
          aria-live="polite"
        >
          {refreshing && (
            <Spinner size="sm" aria-label="Refreshing plan usage" />
          )}
        </span>
      </div>
      <div className="flex flex-col divide-y sm:flex-row sm:divide-x sm:divide-y-0">
        {teamColumns(entries).map((column) => (
          <div key={column[0]?.accountLabel} className="divide-y sm:w-72 sm:shrink-0">
            {column.map((entry, index) => (
              <ListEnter
                key={entry.providerAccountId ?? entry.accountLabel}
                index={index}
              >
                <UsageProviderSection entry={entry} now={now} />
              </ListEnter>
            ))}
          </div>
        ))}
      </div>
      {capturedAt !== undefined && (
        <div className="bg-secondary py-1.5 pr-1.5 pl-3">
          <p className="text-muted-foreground text-xs">
            updated {compactRelativeTime(capturedAt)} ago
          </p>
        </div>
      )}
    </div>
  );
}
