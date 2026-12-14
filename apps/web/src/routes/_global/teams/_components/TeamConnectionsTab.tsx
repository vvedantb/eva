import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { api, type Id } from "@eva/backend";
import {
  Badge,
  SettingsSection,
  SettingsToggleRow,
  Switch,
} from "@vvedantb/ui";
import { ConnectionRows } from "@/lib/components/connections/ConnectionRows";
import { CONNECTOR_LOGOS } from "@/lib/components/connections/connectorLogos";
import { catchMutationError } from "@/lib/utils/mutationToast";

type TeamConnectorUse = NonNullable<
  FunctionReturnType<typeof api.connectedAccounts.listTeamConnections>
>["apps"][number];
type ConnectorChange = Pick<
  FunctionArgs<typeof api.connectedAccounts.setTeamConnector>,
  "enabled" | "allowWrites"
>;

/** The team's sign-ins, and which connectors all its apps get. Owners manage both. */
export function TeamConnectionsTab({ teamId }: { teamId: Id<"teams"> }) {
  const team = useQuery(api.connectedAccounts.listTeamConnections, { teamId });
  const setTeamConnector = useMutation(api.connectedAccounts.setTeamConnector);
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
        <SettingsSection title="Used in apps" bodyVariant="list">
          {team.apps.map((use) => (
            <TeamConnectorRow
              key={use.provider}
              use={use}
              canManage={canManage}
              onChange={(change) =>
                void catchMutationError(
                  setTeamConnector({ teamId, provider: use.provider, ...change }),
                  `Couldn't update ${use.label}`,
                  `team-connector-${use.provider}`,
                )
              }
            />
          ))}
        </SettingsSection>
      ) : null}
    </div>
  );
}

function TeamConnectorRow({
  use,
  canManage,
  onChange,
}: {
  use: TeamConnectorUse;
  canManage: boolean;
  onChange: (change: ConnectorChange) => void;
}) {
  const Logo = CONNECTOR_LOGOS[use.provider];
  return (
    <div>
      <SettingsToggleRow
        title={
          <span className="flex items-center gap-2">
            <Logo size={16} className="shrink-0" />
            {use.label}
            {use.enabled && use.readOnly ? (
              <Badge variant="secondary">Read-only</Badge>
            ) : null}
          </span>
        }
        action={
          <Switch
            checked={use.enabled}
            disabled={!canManage}
            onCheckedChange={(next) => onChange({ enabled: next })}
            aria-label={`Use ${use.label} in team apps`}
          />
        }
      />
      {use.enabled && use.writes === "optIn" ? (
        <SettingsToggleRow
          className="pt-0"
          title="Allow writes"
          action={
            <Switch
              checked={!use.readOnly}
              disabled={!canManage}
              onCheckedChange={(allow) => onChange({ allowWrites: allow })}
              aria-label={`Allow ${use.label} writes`}
            />
          }
        />
      ) : null}
    </div>
  );
}
