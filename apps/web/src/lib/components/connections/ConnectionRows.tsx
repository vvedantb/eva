import { useState } from "react";
import { useAction, useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import { Badge, Button, Spinner, toast } from "@vvedantb/ui";
import {
  connectorBadgeVariant,
  connectorSourceLabel,
  statusDetail,
  type ConnectorProviderId,
  type ConnectorStatus,
} from "@eva/shared/connectorStatus";
import { withMutationToast } from "@/lib/utils/mutationToast";
import { CONNECTOR_LOGOS } from "./connectorLogos";

/**
 * One row per connector with Connect or Disconnect. Without `teamId` the
 * rows are the caller's own sign-ins; with it they are that team's
 * connections, and only owners (`canManage`) see the buttons.
 */
export function ConnectionRows({
  statuses,
  returnPath,
  teamId,
  canManage = true,
}: {
  statuses: ReadonlyArray<ConnectorStatus> | undefined;
  returnPath: string;
  teamId?: Id<"teams">;
  canManage?: boolean;
}) {
  const startOAuth = useMutation(api.connectedAccounts.startOAuth);
  const disconnect = useAction(api.connectedAccounts.disconnect);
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
        return (
          <div
            key={status.provider}
            className="flex max-sm:flex-wrap items-center gap-3 px-4 py-3"
          >
            <Logo size={20} className="shrink-0" />
            <div className="min-w-0 flex-1 basis-full sm:basis-auto">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-medium">{status.label}</p>
                <Badge variant={connectorBadgeVariant(status.source)}>
                  {connectorSourceLabel(status.source)}
                </Badge>
              </div>
              {status.source === "none" ? null : (
                <p className="text-xs text-muted-foreground">
                  {statusDetail(status)}
                </p>
              )}
              {!status.oauthConfigured && status.source !== "oauth" ? (
                <p className="text-xs text-muted-foreground">
                  Eva {status.label} app is not configured yet.
                </p>
              ) : null}
            </div>
            {!canManage ? null : status.source === "oauth" ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => remove(status.provider)}
              >
                Disconnect
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={!status.oauthConfigured || busy === status.provider}
                onClick={() => void connect(status.provider, status.label)}
              >
                {busy === status.provider ? "Connecting…" : "Connect"}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
