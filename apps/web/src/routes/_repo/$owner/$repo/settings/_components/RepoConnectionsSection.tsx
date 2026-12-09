import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { Link } from "@tanstack/react-router";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { api, type Id } from "@eva/backend";
import { statusDetail } from "@eva/shared/connectorStatus";
import {
  Badge,
  Input,
  SettingsField,
  SettingsSection,
  SettingsToggleRow,
  Spinner,
  Switch,
} from "@vvedantb/ui";
import { CONNECTOR_LOGOS } from "@/lib/components/connections/connectorLogos";
import { catchMutationError } from "@/lib/utils/mutationToast";

type RepoConnector = FunctionReturnType<
  typeof api.connectedAccounts.listRepoConnectors
>[number];
type ConnectorChange = Omit<
  FunctionArgs<typeof api.connectedAccounts.setRepoConnector>,
  "repoId" | "provider"
>;

/** Which of the user's connections this app's sandboxes get, and how. */
export function RepoConnectionsSection({
  repoId,
}: {
  repoId: Id<"githubRepos">;
}) {
  const connectors = useQuery(api.connectedAccounts.listRepoConnectors, {
    repoId,
  });
  const setRepoConnector = useMutation(api.connectedAccounts.setRepoConnector);
  return (
    <SettingsSection
      title="Connections"
      bodyVariant="list"
      action={
        <Link
          to="/settings/connections"
          className="text-xs text-primary hover:underline"
        >
          Manage sign-ins →
        </Link>
      }
    >
      {connectors === undefined ? (
        <div className="flex items-center justify-center py-8">
          <Spinner size="lg" />
        </div>
      ) : (
        connectors.map((connector) => (
          <RepoConnectionRow
            key={connector.status.provider}
            connector={connector}
            onChange={(change) =>
              void catchMutationError(
                setRepoConnector({
                  repoId,
                  provider: connector.status.provider,
                  ...change,
                }),
                `Couldn't update ${connector.status.label}`,
                `repo-connector-${connector.status.provider}`,
              )
            }
          />
        ))
      )}
    </SettingsSection>
  );
}

function RepoConnectionRow({
  connector,
  onChange,
}: {
  connector: RepoConnector;
  onChange: (change: ConnectorChange) => void;
}) {
  const { status, enabled, readOnly, writes, scope, scopeField } = connector;
  const Logo = CONNECTOR_LOGOS[status.provider];
  return (
    <div>
      <SettingsToggleRow
        title={
          <span className="flex items-center gap-2">
            <Logo size={16} className="shrink-0" />
            {status.label}
            {enabled && readOnly ? (
              <Badge variant="secondary">Read-only</Badge>
            ) : null}
          </span>
        }
        description={statusDetail(status)}
        action={
          <Switch
            checked={enabled}
            onCheckedChange={(next) => onChange({ enabled: next })}
            aria-label={`Use ${status.label} in this app`}
          />
        }
      />
      {enabled && scopeField ? (
        <div className="px-4 pb-3">
          <SettingsField label={scopeField.label}>
            <Input
              key={scope ?? ""}
              className="h-9"
              placeholder={scopeField.placeholder}
              defaultValue={scope ?? ""}
              onBlur={(event) => {
                const next = event.target.value.trim();
                if (next !== (scope ?? "")) onChange({ scope: next });
              }}
            />
          </SettingsField>
        </div>
      ) : null}
      {enabled && writes === "optIn" ? (
        <SettingsToggleRow
          className="pt-0"
          title="Allow writes"
          action={
            <Switch
              checked={!readOnly}
              onCheckedChange={(allow) => onChange({ allowWrites: allow })}
              aria-label={`Allow ${status.label} writes`}
            />
          }
        />
      ) : null}
    </div>
  );
}
