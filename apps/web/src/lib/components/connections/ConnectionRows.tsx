import { useState } from "react";
import { IconChevronRight } from "@tabler/icons-react";
import type { Id } from "@eva/backend";
import { Badge, Spinner } from "@vvedantb/ui";
import {
  groupConnectors,
  isConnectorConnected,
  isConnectorUnavailable,
  type ConnectorProviderId,
  type ConnectorStatus,
  type ConnectorWritesChoice,
} from "@eva/shared/connectorStatus";
import { CONNECTOR_LOGOS } from "./connectorLogos";
import { ConnectionDialog } from "./ConnectionDialog";

/**
 * Connectors in titled sections, one clickable row each (logo, name, status).
 * A row opens `ConnectionDialog`, which holds Connect, Disconnect and "Allow writes".
 */
export function ConnectionRows({
  statuses,
  writes,
  returnPath,
  teamId,
  canManage,
}: {
  statuses: ReadonlyArray<ConnectorStatus> | undefined;
  writes: ReadonlyArray<ConnectorWritesChoice>;
  returnPath: string;
  teamId: Id<"teams">;
  canManage: boolean;
}) {
  const [openProvider, setOpenProvider] = useState<ConnectorProviderId | null>(
    null,
  );

  if (statuses === undefined) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner size="lg" />
      </div>
    );
  }
  const openStatus = statuses.find((s) => s.provider === openProvider);
  return (
    <div className="space-y-6">
      {groupConnectors(statuses).map((section) => (
        <section key={section.title} className="space-y-2">
          <h3 className="px-1 text-sm font-medium">{section.title}</h3>
          <div className="rounded-surface bg-card p-1">
            {section.statuses.map((status) => (
              <ConnectionRow
                key={status.provider}
                status={status}
                onOpen={() => setOpenProvider(status.provider)}
              />
            ))}
          </div>
        </section>
      ))}
      <ConnectionDialog
        status={openStatus}
        choice={writes.find((entry) => entry.provider === openProvider)}
        returnPath={returnPath}
        teamId={teamId}
        canManage={canManage}
        onClose={() => setOpenProvider(null)}
      />
    </div>
  );
}

function ConnectionRow({
  status,
  onOpen,
}: {
  status: ConnectorStatus;
  onOpen: () => void;
}) {
  const Logo = CONNECTOR_LOGOS[status.provider];
  const connected = isConnectorConnected(status);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="motion-press flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left hover:bg-accent-soft"
    >
      <Logo size={24} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium">{status.label}</p>
          {isConnectorUnavailable(status) ? (
            <Badge variant="outline">Unavailable</Badge>
          ) : null}
        </div>
        <p
          className={
            connected ? "text-sm text-success" : "text-sm text-muted-foreground"
          }
        >
          {connected ? "Connected" : "Not connected"}
        </p>
      </div>
      {connected ? (
        <span className="text-sm text-muted-foreground">Configure</span>
      ) : null}
      <IconChevronRight size={16} className="text-muted-foreground" />
    </button>
  );
}
