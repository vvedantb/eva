import { api } from "@eva/backend";
import { canRunByHand } from "@eva/shared/automations";
import { IconPlayerPause, IconPlayerPlay, IconPower, IconTrash } from "@tabler/icons-react-native";
import { ConfirmDialog, SheetRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { FooterSheet } from "@/chat/ComposerFooter";

type Automation = FunctionReturnType<typeof api.automations.list>[number];

export type RowSheet = "closed" | "actions" | "confirmDelete";

/** A list row's long-press actions, as the web's right-click menu. */
export function AutomationRowSheet({
  automation,
  sheet,
  onChange,
}: {
  automation: Automation;
  sheet: RowSheet;
  onChange: (sheet: RowSheet) => void;
}) {
  const runNow = useMutation(api.automations.runNow);
  const update = useMutation(api.automations.update);
  const uninstall = useMutation(api.automations.uninstallSystemAutomation);
  const remove = useMutation(api.automations.remove);
  const { systemKey } = automation;
  const act = (action: Promise<unknown>, failure: string, id: string) => {
    onChange("closed");
    action.catch(() => toast.error(failure, { id }));
  };

  return (
    <>
      <FooterSheet open={sheet === "actions"} onOpenChange={(open) => onChange(open ? "actions" : "closed")} title={automation.title}>
        {canRunByHand(automation.trigger) && automation.description ? (
          <SheetRow
            icon={IconPlayerPlay}
            title="Run now"
            onPress={() => act(runNow({ automationId: automation._id }), "Couldn't start run", "automation-run-now")}
          />
        ) : null}
        <SheetRow
          icon={automation.enabled ? IconPlayerPause : IconPower}
          title={automation.enabled ? "Disable" : "Enable"}
          onPress={() => act(update({ id: automation._id, enabled: !automation.enabled }), "Couldn't update automation", "automation-enabled")}
        />
        <SheetRow
          icon={IconTrash}
          title={systemKey === undefined ? "Delete" : "Uninstall"}
          onPress={() => {
            if (systemKey === undefined) onChange("confirmDelete");
            else act(uninstall({ repoId: automation.repoId, key: systemKey }), "Couldn't uninstall automation", "system-automation-uninstall");
          }}
        />
      </FooterSheet>
      <ConfirmDialog
        open={sheet === "confirmDelete"}
        onOpenChange={(open) => onChange(open ? "confirmDelete" : "closed")}
        title="Delete Automation"
        description={`Are you sure you want to delete ${automation.title}? This will permanently delete the automation, its cron schedule, and all run history. This action cannot be undone.`}
        confirmLabel="Delete Automation"
        variant="destructive"
        onConfirm={() => act(remove({ id: automation._id }), "Couldn't delete automation", "automation-delete")}
      />
    </>
  );
}
