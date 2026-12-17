import { useState } from "react";
import { useAction, useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import { Badge, Button, Spinner, Switch, toast } from "@vvedantb/ui";
import {
  isConnectorUnavailable,
  type ConnectorProviderId,
  type ConnectorStatus,
  type ConnectorWritesChoice,
} from "@eva/shared/connectorStatus";
import { catchMutationError, withMutationToast } from "@/lib/utils/mutationToast";
import { CONNECTOR_LOGOS } from "./connectorLogos";

/**
 * One row per team connection, with Connect or Disconnect for team owners
 * (`canManage`), and an indented "Allow writes" switch under a connected
 * connector that can opt in to writes.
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
  const startOAuth = useMutation(api.connectedAccounts.startOAuth);
  const disconnect = useAction(api.connectedAccounts.disconnect);
  const setWrites = useMutation(api.connectedAccounts.setTeamConnectorWrites);
  const [busy, setBusy] = useState<ConnectorProviderId | null>(null);

  const connect = async (provider: ConnectorProviderId, label: string) => {
    if (busy) return;
    setBusy(provider);
    try {
      window.location.assign(
        await startOAuth({ provider, returnPath, teamId }),
      );
    } catch {
      toast.error(`Couldn't start ${label} sign-in`, {
        id: `connector-connect-${provider}`,
      });
      setBusy(null);
    }
  };

  const remove = (provider: ConnectorProviderId) => {
    void withMutationToast(
      disconnect({ provider, teamId }),
      "Disconnected",
      "Couldn't disconnect",
      `connector-disconnect-${provider}`,
    );
  };

  if (statuses === undefined) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner size="lg" />
      </div>
    );
  }
  return (
    <div className="divide-y divide-border/50">
      {statuses.map((status) => {
        const Logo = CONNECTOR_LOGOS[status.provider];
        const connectButton = status.oauthConfigured ? (
          <Button
            size="sm"
            disabled={busy === status.provider}
            onClick={() => void connect(status.provider, status.label)}
          >
            {busy === status.provider
              ? "Connecting…"
              : status.needsReconnect
                ? "Reconnect"
                : "Connect"}
          </Button>
        ) : null;
        const choice =
          status.source === "none"
            ? undefined
            : writes.find((entry) => entry.provider === status.provider);
        return (
          <div key={status.provider}>
          <div className="flex max-sm:flex-wrap items-center gap-3 px-4 py-3">
            <Logo size={20} className="shrink-0" />
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <p className="truncate text-sm font-medium">{status.label}</p>
              {isConnectorUnavailable(status) ? (
                <Badge variant="outline">Unavailable</Badge>
              ) : null}
            </div>
            {!canManage ? null : status.source === "oauth" ? (
              <div className="flex items-center gap-2">
                {status.needsReconnect ? connectButton : null}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => remove(status.provider)}
                >
                  Disconnect
                </Button>
              </div>
            ) : (
              connectButton
            )}
          </div>
          {choice ? (
            <div className="flex items-center gap-3 pb-3 pl-12 pr-4">
              <p className="flex-1 text-sm text-muted-foreground">
                Allow writes
              </p>
              <Switch
                checked={choice.allowWrites}
                disabled={!canManage}
                onCheckedChange={(allowWrites) =>
                  void catchMutationError(
                    setWrites({ teamId, provider: status.provider, allowWrites }),
                    `Couldn't update ${status.label}`,
                    `team-connector-${status.provider}`,
                  )
                }
                aria-label={`Allow ${status.label} writes`}
              />
            </div>
          ) : null}
          </div>
        );
      })}
    </div>
  );
}
