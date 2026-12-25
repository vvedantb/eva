import { CenteredSpinner, EmptyState } from "@vvedantb/ui";
import { IconInbox } from "@tabler/icons-react";
import type { Id } from "@eva/backend";
import { InboxRowItem } from "@/lib/components/inbox/InboxRowItem";
import type { InboxRow } from "@eva/shared/inbox";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

export function InboxList({
  rows,
  repoById,
  selectedKey,
  onSelect,
}: {
  rows: InboxRow[] | undefined;
  repoById: Map<Id<"githubRepos">, RepoWithLogo>;
  selectedKey: string | null;
  onSelect: (row: InboxRow) => void;
}) {
  if (rows === undefined) return <CenteredSpinner label="Loading inbox" />;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto scrollbar">
        {rows.length === 0 ? (
          <div className="flex min-h-0 flex-1 items-center justify-center">
            <EmptyState.Root enter>
              <EmptyState.Icon icon={IconInbox} size={24} />
              <EmptyState.Title>
                Nothing waiting on you
              </EmptyState.Title>
            </EmptyState.Root>
          </div>
        ) : (
          <section aria-label="Inbox">
            <div className="divide-y divide-border border-b border-border">
              {rows.map((row) => (
                <InboxRowItem
                  key={row.key}
                  row={row}
                  repo={row.repoId ? repoById.get(row.repoId) : undefined}
                  selected={row.key === selectedKey}
                  onSelect={() => onSelect(row)}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
