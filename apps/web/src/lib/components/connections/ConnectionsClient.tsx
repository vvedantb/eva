import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { SettingsPage } from "@/lib/components/settings/SettingsPage";
import { SettingsSection, ErrorBoundary } from "@vvedantb/ui";
import type { ConnectorStatus } from "@eva/shared/connectorStatus";
import { ConnectionRows } from "./ConnectionRows";
import { useEnvConnectorStatuses } from "./useEnvConnectorStatuses";

interface ConnectionsClientProps {
  statusesOverride?: ReadonlyArray<ConnectorStatus>;
}

function ConnectionsView({
  statuses,
}: {
  statuses: ReadonlyArray<ConnectorStatus> | undefined;
}) {
  return (
    <SettingsPage title="Connections">
      <SettingsSection title="Apps" bodyVariant="list">
        <ConnectionRows
          statuses={statuses}
          returnPath="/settings/connections"
        />
      </SettingsSection>
      <p className="px-4 text-xs text-muted-foreground">
        These sign-ins are yours only. Team owners connect shared accounts on
        the team&apos;s Connections tab.
      </p>
    </SettingsPage>
  );
}

function ConnectionsFromServer() {
  const statuses = useQuery(api.connectedAccounts.listStatuses, {});
  return <ConnectionsView statuses={statuses} />;
}

function ConnectionsFromEnv() {
  const statuses = useEnvConnectorStatuses();
  return <ConnectionsView statuses={statuses} />;
}

export function ConnectionsClient({
  statusesOverride,
}: ConnectionsClientProps) {
  if (statusesOverride) {
    return <ConnectionsView statuses={statusesOverride} />;
  }
  return (
    <ErrorBoundary fallback={<ConnectionsFromEnv />}>
      <ConnectionsFromServer />
    </ErrorBoundary>
  );
}
