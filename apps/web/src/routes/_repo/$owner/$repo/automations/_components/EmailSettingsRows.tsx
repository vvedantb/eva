import type { Doc } from "@eva/backend";
import { Switch, SettingsToggleRow } from "@vvedantb/ui";

export function EmailSettingsRows({
  automation,
  commit,
}: {
  automation: Doc<"automations">;
  commit: (fields: { sendEmail?: boolean; emailAutoSend?: boolean }) => void;
}) {
  return (
    <>
      <SettingsToggleRow
        title="Send email"
        description="Email this automation's run summary to the repo's team when a run succeeds."
        action={
          <Switch
            checked={automation.sendEmail === true}
            onCheckedChange={(next) => commit({ sendEmail: next })}
            aria-label="Send email"
          />
        }
      />
      {automation.sendEmail === true ? (
        <SettingsToggleRow
          title="Review before sending"
          description="Keep each email as a draft on its run until you edit and send it."
          action={
            <Switch
              checked={automation.emailAutoSend !== true}
              onCheckedChange={(next) => commit({ emailAutoSend: !next })}
              aria-label="Review before sending"
            />
          }
        />
      ) : null}
    </>
  );
}
