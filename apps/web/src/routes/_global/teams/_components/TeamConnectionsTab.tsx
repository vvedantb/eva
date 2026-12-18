import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { SettingsSection } from "@vvedantb/ui";
import { ConnectionRows } from "@/lib/components/connections/ConnectionRows";

export function TeamConnectionsTab({ teamId }: { teamId: Id<"teams"> }) {
  const team = useQuery(api.connectedAccounts.listTeamConnections, { teamId });
  return (
    <SettingsSection title="Connections" bodyVariant="list">
      <ConnectionRows
        statuses={team?.statuses}
        writes={team?.writes ?? []}
        returnPath={`/teams/${teamId}/connections`}
        teamId={teamId}
        canManage={team?.canManage ?? false}
      />
    </SettingsSection>
  );
}
