import { useMutation } from "convex/react";
import { Link } from "@tanstack/react-router";
import { api, type Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { Input, SettingsField, SettingsSection } from "@vvedantb/ui";
import { CONNECTOR_LOGOS } from "@/lib/components/connections/connectorLogos";
import { catchMutationError } from "@/lib/utils/mutationToast";

/**
 * The project each team-enabled connector uses in this app. The team's
 * Connections tab decides which connectors are on and whether they write.
 */
export function RepoConnectionsSection({
  repoId,
  teamId,
  connectors,
}: {
  repoId: Id<"githubRepos">;
  teamId: Id<"teams"> | undefined;
  connectors: FunctionReturnType<
    typeof api.connectedAccounts.listRepoConnectors
  >;
}) {
  const setScope = useMutation(api.connectedAccounts.setRepoConnectorScope);
  const scoped = connectors.filter(
    (connector) => connector.enabled && connector.scopeField,
  );
  if (scoped.length === 0) return null;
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
      {scoped.map(({ status, scope, scopeField }) => {
        const Logo = CONNECTOR_LOGOS[status.provider];
        return (
          <SettingsField
            key={status.provider}
            label={
              <span className="flex items-center gap-2">
                <Logo size={16} className="shrink-0" />
                {status.label} · {scopeField?.label}
              </span>
            }
          >
            <Input
              key={scope ?? ""}
              className="h-9"
              placeholder={scopeField?.placeholder}
              defaultValue={scope ?? ""}
              onBlur={(event) => {
                const next = event.target.value.trim();
                if (next === (scope ?? "")) return;
                void catchMutationError(
                  setScope({ repoId, provider: status.provider, scope: next }),
                  `Couldn't update ${status.label}`,
                  `repo-connector-${status.provider}`,
                );
              }}
            />
          </SettingsField>
        );
      })}
    </SettingsSection>
  );
}
