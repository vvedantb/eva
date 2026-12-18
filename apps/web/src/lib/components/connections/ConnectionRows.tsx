import { useState } from "react";
import type { Id } from "@eva/backend";
import { Badge, Spinner } from "@vvedantb/ui";
import {
  ConfigureCard,
  ConfigureRow,
  ConfigureSection,
} from "@/lib/components/ui/ConfigureList";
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
        <ConfigureSection key={section.title} title={section.title}>
          <ConfigureCard>
            {section.statuses.map((status) => (
              <ConnectionRow
                key={status.provider}
                status={status}
                onOpen={() => setOpenProvider(status.provider)}
              />
            ))}
          </ConfigureCard>
        </ConfigureSection>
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
    <ConfigureRow
      logo={<Logo size={24} className="shrink-0" />}
      title={status.label}
      badge={
        isConnectorUnavailable(status) ? (
          <Badge variant="outline">Unavailable</Badge>
        ) : null
      }
      status={connected ? "Connected" : "Not connected"}
      tone={connected ? "success" : "muted"}
      configurable={connected}
      onOpen={onOpen}
    />
  );
}
