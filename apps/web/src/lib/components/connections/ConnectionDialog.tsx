import { useState } from "react";
import { useAction, useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Switch,
  toast,
} from "@vvedantb/ui";
import {
  isConnectorConnected,
  isConnectorUnavailable,
  type ConnectorStatus,
  type ConnectorWritesChoice,
} from "@eva/shared/connectorStatus";
import { catchMutationError, withMutationToast } from "@/lib/utils/mutationToast";
import { CONNECTOR_LOGOS } from "./connectorLogos";

/**
 * The Configure modal for one team connection: Connect, Reconnect and
 * Disconnect for owners (`canManage`), the "Allow writes" switch, and the
 * "Unavailable" state. Members see the same content read-only.
 */
export function ConnectionDialog({
  status,
  choice,
  returnPath,
  teamId,
  canManage,
  onClose,
}: {
  status: ConnectorStatus | undefined;
  choice: ConnectorWritesChoice | undefined;
  returnPath: string;
  teamId: Id<"teams">;
  canManage: boolean;
  onClose: () => void;
}) {
  const startOAuth = useMutation(api.connectedAccounts.startOAuth);
  const disconnect = useAction(api.connectedAccounts.disconnect);
  const setWrites = useMutation(api.connectedAccounts.setTeamConnectorWrites);
  const [connecting, setConnecting] = useState(false);

  const connect = async (current: ConnectorStatus) => {
    if (connecting) return;
    setConnecting(true);
    try {
      window.location.assign(
        await startOAuth({ provider: current.provider, returnPath, teamId }),
      );
    } catch {
      toast.error(`Couldn't start ${current.label} sign-in`, {
        id: `connector-connect-${current.provider}`,
      });
      setConnecting(false);
    }
  };

  const remove = (current: ConnectorStatus) => {
    void withMutationToast(
      disconnect({ provider: current.provider, teamId }),
      "Disconnected",
      "Couldn't disconnect",
      `connector-disconnect-${current.provider}`,
    );
  };

  const Logo = status ? CONNECTOR_LOGOS[status.provider] : null;
  const showChoice = status && isConnectorConnected(status) ? choice : undefined;
  return (
    <Dialog open={status !== undefined} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        {status && Logo ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Logo size={20} className="shrink-0" />
                {status.label}
              </DialogTitle>
            </DialogHeader>
            <p
              className={
                isConnectorConnected(status)
                  ? "text-sm text-success"
                  : "text-sm text-muted-foreground"
              }
            >
              {isConnectorUnavailable(status)
                ? "Unavailable"
                : isConnectorConnected(status)
                  ? "Connected"
                  : "Not connected"}
            </p>
            {showChoice ? (
              <div className="flex items-center gap-3">
                <p className="flex-1 text-sm">Allow writes</p>
                <Switch
                  checked={showChoice.allowWrites}
                  disabled={!canManage}
                  onCheckedChange={(allowWrites) =>
                    void catchMutationError(
                      setWrites({
                        teamId,
                        provider: status.provider,
                        allowWrites,
                      }),
                      `Couldn't update ${status.label}`,
                      `team-connector-${status.provider}`,
                    )
                  }
                  aria-label={`Allow ${status.label} writes`}
                />
              </div>
            ) : null}
            {canManage ? (
              <div className="flex justify-end gap-2">
                {status.source === "oauth" ? (
                  <Button variant="outline" onClick={() => remove(status)}>
                    Disconnect
                  </Button>
                ) : null}
                {status.oauthConfigured &&
                (status.source !== "oauth" || status.needsReconnect) ? (
                  <Button
                    disabled={connecting}
                    onClick={() => void connect(status)}
                  >
                    {connecting
                      ? "Connecting…"
                      : status.needsReconnect
                        ? "Reconnect"
                        : "Connect"}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
