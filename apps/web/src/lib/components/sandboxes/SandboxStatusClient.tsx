import { useQuery } from "convex/react";
import { Link } from "@tanstack/react-router";
import { api } from "@eva/backend";
import { ownerLabel } from "@eva/shared";
import {
  awakeSandboxesTitle,
  keptAwakeLine,
  turnOffLabel,
} from "@eva/shared/sandboxAwake";
import { Spinner, SettingsToggleRow, SettingsSection } from "@vvedantb/ui";
import { SettingsPage } from "@/lib/components/settings/SettingsPage";

/**
 * Every awake sandbox the user can see, who last kept it awake, and when it
 * will turn off. Replaces the old per-sandbox "Kept awake by" line.
 */
export function SandboxStatusClient() {
  const data = useQuery(api.sandboxIdlePause.listAwakeSandboxes);
  const autoStop = useQuery(api.sandboxAutoStop.getSandboxAutoStopSettings);

  if (data === undefined || autoStop === undefined) {
    return (
      <SettingsPage title="Sandbox status">
        <div className="flex items-center justify-center py-12">
          <Spinner />
        </div>
      </SettingsPage>
    );
  }

  return (
    <SettingsPage title="Sandbox status">
      <SettingsSection
        title={awakeSandboxesTitle(data.sandboxes.length)}
        description={
          autoStop.enabled
            ? `Daily stop at ${autoStop.time} (${autoStop.timeZone})`
            : undefined
        }
        bodyVariant="list"
      >
        {data.sandboxes.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            No sandboxes are awake.
          </p>
        ) : (
          data.sandboxes.map((sandbox) => (
            <SettingsToggleRow
              key={sandbox.entityId}
              title={
                sandbox.href ? (
                  <Link to={sandbox.href} className="hover:underline">
                    {sandbox.title}
                  </Link>
                ) : (
                  sandbox.title
                )
              }
              description={
                <>
                  {`${sandbox.repoLabel} · ${ownerLabel(sandbox.kind)} · `}
                  <span data-pii>{keptAwakeLine(sandbox)}</span>
                </>
              }
              action={
                <span className="text-xs text-muted-foreground tabular-nums">
                  {turnOffLabel(sandbox, data.mode)}
                </span>
              }
            />
          ))
        )}
      </SettingsSection>
    </SettingsPage>
  );
}
