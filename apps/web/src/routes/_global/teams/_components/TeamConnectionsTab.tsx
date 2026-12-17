import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import { SettingsSection, SettingsToggleRow, Switch } from "@vvedantb/ui";
import { ConnectionRows } from "@/lib/components/connections/ConnectionRows";
import { CONNECTOR_LOGOS } from "@/lib/components/connections/connectorLogos";
import { catchMutationError } from "@/lib/utils/mutationToast";

/** The team's sign-ins, and which connectors may write in its apps. Owners manage both. */
export function TeamConnectionsTab({ teamId }: { teamId: Id<"teams"> }) {
  const team = useQuery(api.connectedAccounts.listTeamConnections, { teamId });
  const setWrites = useMutation(api.connectedAccounts.setTeamConnectorWrites);
  const canManage = team?.canManage ?? false;
  return (
    <div className="flex flex-col gap-6">
      <SettingsSection title="Connections" bodyVariant="list">
        <ConnectionRows
          statuses={team?.statuses}
          returnPath={`/teams/${teamId}/connections`}
          teamId={teamId}
          canManage={canManage}
        />
      </SettingsSection>
      {team ? (
        <SettingsSection title="Allow writes" bodyVariant="list">
          {team.writes.map((connector) => {
            const Logo = CONNECTOR_LOGOS[connector.provider];
            return (
              <SettingsToggleRow
                key={connector.provider}
                title={
                  <span className="flex items-center gap-2">
                    <Logo size={16} className="shrink-0" />
                    {connector.label}
                  </span>
                }
                action={
                  <Switch
                    checked={connector.allowWrites}
                    disabled={!canManage}
                    onCheckedChange={(allowWrites) =>
                      void catchMutationError(
                        setWrites({
                          teamId,
                          provider: connector.provider,
                          allowWrites,
                        }),
                        `Couldn't update ${connector.label}`,
                        `team-connector-${connector.provider}`,
                      )
                    }
                    aria-label={`Allow ${connector.label} writes`}
                  />
                }
              />
            );
          })}
        </SettingsSection>
      ) : null}
    </div>
  );
}
