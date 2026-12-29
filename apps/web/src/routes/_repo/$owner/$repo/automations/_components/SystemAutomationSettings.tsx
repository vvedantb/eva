import { useMutation } from "convex/react";
import { useNavigate } from "@tanstack/react-router";
import { api, triggerHasEvent } from "@eva/backend";
import type { Doc } from "@eva/backend";
import { Button, Switch, toast, SettingsStack, SettingsToggleRow, SettingsSection } from "@vvedantb/ui";
import { LazyAutomationCronField } from "./LazyAutomationCronField";
import { useRepo } from "@/lib/contexts/RepoContext";
import { AutomationModelSection } from "./AutomationModelSection";
import { AlertWebhookFields } from "./AlertWebhookFields";
import { EmailSettingsRows } from "./EmailSettingsRows";
import { VideoSettingsRow } from "./VideoSettingsRow";
import { IssueLabelField } from "./TriggerSection";
import {
  AUTO_MERGE_DESCRIPTION,
  automationTriggerOf,
  createsTasks,
  describeTrigger,
} from "./trigger";

export function SystemAutomationSettings({
  automation,
  systemKey,
  repoOwner,
  repoName,
}: {
  automation: Doc<"automations">;
  systemKey: string;
  repoOwner: string;
  repoName: string;
}) {
  const { repoId } = useRepo();
  const navigate = useNavigate();
  const updateAutomation = useMutation(api.automations.update);
  const uninstall = useMutation(api.automations.uninstallSystemAutomation);
  const trigger = automationTriggerOf(automation);

  const commit = (
    fields: Omit<Parameters<typeof updateAutomation>[0], "id">,
  ) =>
    updateAutomation({ id: automation._id, ...fields }).then(
      () => undefined,
      () => {
        toast.error("Couldn't save changes", { id: "automation-saved" });
      },
    );

  return (
    <SettingsStack>
      {trigger.kind === "cron" ? (
        <LazyAutomationCronField
          cronSchedule={automation.cronSchedule}
          onSave={(cronSchedule) => commit({ cronSchedule })}
        />
      ) : (
        <SettingsSection
          title="Trigger"
          description={describeTrigger(trigger)}
          bodyVariant={
            triggerHasEvent(trigger, "issue_labeled") ||
            triggerHasEvent(trigger, "production_alert")
              ? "form"
              : "compact"
          }
          bodyClassName={
            triggerHasEvent(trigger, "production_alert")
              ? "grid gap-5"
              : undefined
          }
        >
          {trigger.kind === "event" &&
          triggerHasEvent(trigger, "issue_labeled") ? (
            <IssueLabelField
              trigger={trigger}
              onChange={(next) => commit({ trigger: next })}
            />
          ) : triggerHasEvent(trigger, "production_alert") ? (
            <AlertWebhookFields automationId={automation._id} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Runs automatically; there is no schedule to set.
            </p>
          )}
        </SettingsSection>
      )}

      <SettingsSection title="Prompt">
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
          {automation.description}
        </p>
      </SettingsSection>

      {createsTasks(trigger) || trigger.kind === "cron" ? (
      <SettingsSection title="Behaviour" bodyVariant="list">
        {createsTasks(trigger) ? (
          <SettingsToggleRow
            title="Start tasks automatically"
            description="Start each new task as soon as it is created. When off, tasks wait in To do for someone to start them."
            action={
              <Switch
                checked={automation.autoStartTasks !== false}
                onCheckedChange={(next) => commit({ autoStartTasks: next })}
                aria-label="Start tasks automatically"
              />
            }
          />
        ) : null}
        {triggerHasEvent(trigger, "main_ci_failed") ? (
          <SettingsToggleRow
            title="Merge safe fixes automatically"
            description={AUTO_MERGE_DESCRIPTION}
            action={
              <Switch
                checked={automation.autoMerge === true}
                onCheckedChange={(next) => commit({ autoMerge: next })}
                aria-label="Merge safe fixes automatically"
              />
            }
          />
        ) : null}
        {trigger.kind === "cron" ? (
          <>
            <EmailSettingsRows automation={automation} commit={commit} />
            <VideoSettingsRow automation={automation} commit={commit} />
          </>
        ) : null}
      </SettingsSection>
      ) : null}

      <AutomationModelSection automation={automation} commit={commit} />

      <SettingsSection
        title="Uninstall"
        description="Remove this automation from the app. Reinstalling it from the Automations Hub brings its run history back."
        bodyVariant="compact"
        bodyClassName="flex justify-end"
      >
        <Button
          variant="destructive"
          size="sm"
          onClick={() => {
            void uninstall({ repoId, key: systemKey })
              .then(() =>
                navigate({
                  to: "/$owner/$repo/automations",
                  params: { owner: repoOwner, repo: repoName },
                }),
              )
              .catch(() =>
                toast.error("Couldn't uninstall automation", {
                  id: "automation-saved",
                }),
              );
          }}
        >
          Uninstall
        </Button>
      </SettingsSection>

      <p className="px-4 text-xs leading-relaxed text-muted-foreground">
        This automation is built into eva. Its title, prompt, trigger and
        report-only mode are managed by eva;{" "}
        {trigger.kind === "cron"
          ? "the schedule and model are yours to change."
          : "the model is yours to change."}
      </p>
    </SettingsStack>
  );
}
