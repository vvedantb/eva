import { useMutation } from "convex/react";
import { Link } from "@tanstack/react-router";
import { api, type Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { Input, SettingsField, SettingsSection } from "@vvedantb/ui";
import { CONNECTOR_LOGOS } from "@/lib/components/connections/connectorLogos";
import { ConvexDeploymentFields } from "./ConvexDeploymentFields";
import { useDraftField } from "@eva/shared/draftField";
import { catchMutationError } from "@/lib/utils/mutationToast";

type RepoConnector = FunctionReturnType<
  typeof api.connectedAccounts.listRepoConnectors
>[number];
type RepoConvex = FunctionReturnType<typeof api.convexDeployments.forRepo>;

export function RepoConnectionsSection({
  repoId,
  teamId,
  connectors,
  convex,
}: {
  repoId: Id<"githubRepos">;
  teamId: Id<"teams"> | undefined;
  connectors: RepoConnector[];
  convex: RepoConvex;
}) {
  const scoped = connectors.filter(
    (connector) => connector.status.source !== "none" && connector.scopeField,
  );
  if (scoped.length === 0 && !convex) return null;
  return (
    <SettingsSection
      title="Connections"
      action={
        teamId ? (
          <Link
            to="/teams/$teamId/$teamTab"
            params={{ teamId, teamTab: "connections" }}
            className="text-xs text-primary hover:underline"
          >
            Team connections →
          </Link>
        ) : null
      }
    >
      <div className="grid gap-5">
        {scoped.map((connector) => (
          <ConnectorScopeField
            key={`${repoId}-${connector.status.provider}`}
            repoId={repoId}
            connector={connector}
          />
        ))}
        {convex ? (
          <ConvexDeploymentFields
            key={`${repoId}-convex`}
            repoId={repoId}
            canManage={convex.canManage}
            picked={convex.picked}
          />
        ) : null}
      </div>
    </SettingsSection>
  );
}

function ConnectorScopeField({
  repoId,
  connector: { status, scope, scopeField },
}: {
  repoId: Id<"githubRepos">;
  connector: RepoConnector;
}) {
  const setScope = useMutation(api.connectedAccounts.setRepoConnectorScope);
  const saved = scope ?? "";
  const field = useDraftField(saved, (text) => {
    const next = text.trim();
    if (next === saved) return;
    return catchMutationError(
      setScope({ repoId, provider: status.provider, scope: next }),
      `Couldn't update ${status.label}`,
      `repo-connector-${status.provider}`,
    );
  });
  const Logo = CONNECTOR_LOGOS[status.provider];
  return (
    <SettingsField
      label={
        <span className="flex items-center gap-2">
          <Logo size={16} className="shrink-0" />
          {status.label} · {scopeField?.label}
        </span>
      }
    >
      <Input
        className="h-9"
        placeholder={scopeField?.placeholder}
        value={field.value}
        onChange={(event) => field.setDraft(event.target.value)}
        onBlur={field.commit}
      />
    </SettingsField>
  );
}
