import { useId } from "react";
import {
  DEFAULT_ISSUE_LABEL,
  USER_REPO_EVENTS,
  type AutomationTrigger,
  type RepoEventKind,
} from "@eva/backend";
import { useDraftField } from "@eva/shared/draftField";
import {
  repoEventTitle,
  triggerForKind,
  withTriggerEvent,
} from "@eva/shared/automations";
import {
  Input,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  SettingsField,
  SettingsSection,
  SettingsToggleRow,
  TabsTransition,
} from "@vvedantb/ui";

const TRIGGER_KINDS = ["cron", "event"] as const;

export function TriggerSection({
  trigger,
  onChange,
  schedule,
}: {
  trigger: AutomationTrigger;
  onChange: (next: AutomationTrigger) => Promise<void>;
  schedule: React.ReactNode;
}) {
  return (
    <>
      <SettingsSection
        title="Trigger"
        description={
          trigger.kind === "cron"
            ? "Runs on a schedule."
            : "Runs each time one of these events happens in this repo."
        }
        bodyVariant="compact"
        bodyClassName="grid gap-5"
      >
        <Tabs
          value={trigger.kind}
          onValueChange={(value) => {
            if (value === trigger.kind) return;
            void onChange(triggerForKind(value === "event" ? "event" : "cron"));
          }}
        >
          <TabsList>
            <TabsTrigger value="cron">Schedule</TabsTrigger>
            <TabsTrigger value="event">Event</TabsTrigger>
          </TabsList>
        </Tabs>
        {trigger.kind === "event" &&
        trigger.events.includes("issue_labeled") ? (
          <IssueLabelField trigger={trigger} onChange={onChange} />
        ) : null}
      </SettingsSection>
      <TabsTransition value={trigger.kind} order={TRIGGER_KINDS}>
        {trigger.kind === "event" ? (
          <EventSwitches trigger={trigger} onChange={onChange} />
        ) : (
          schedule
        )}
      </TabsTransition>
    </>
  );
}

function EventSwitches({
  trigger,
  onChange,
}: {
  trigger: Extract<AutomationTrigger, { kind: "event" }>;
  onChange: (next: AutomationTrigger) => void;
}) {
  const toggle = (event: RepoEventKind, on: boolean) =>
    onChange(withTriggerEvent(trigger, event, on));
  return (
    <SettingsSection title="Runs when" bodyVariant="list">
      {USER_REPO_EVENTS.map((event) => {
        const on = trigger.events.includes(event);
        const title = repoEventTitle(event);
        return (
          <SettingsToggleRow
            key={event}
            title={title}
            action={
              <Switch
                checked={on}
                disabled={on && trigger.events.length === 1}
                onCheckedChange={(next) => toggle(event, next)}
                aria-label={title}
              />
            }
          />
        );
      })}
    </SettingsSection>
  );
}

export function IssueLabelField({
  trigger,
  onChange,
}: {
  trigger: Extract<AutomationTrigger, { kind: "event" }>;
  onChange: (next: AutomationTrigger) => Promise<void> | void;
}) {
  const labelFieldId = useId();
  const current = trigger.label ?? DEFAULT_ISSUE_LABEL;
  const field = useDraftField(current, (text) => {
    const label = text.trim() || DEFAULT_ISSUE_LABEL;
    if (label !== current) return onChange({ ...trigger, label });
  });
  return (
    <SettingsField
      label="Issue label"
      htmlFor={labelFieldId}
      description="Adding this label to a GitHub issue fires the automation."
    >
      <Input
        id={labelFieldId}
        placeholder={DEFAULT_ISSUE_LABEL}
        value={field.value}
        onChange={(e) => field.setDraft(e.target.value)}
        onBlur={field.commit}
      />
    </SettingsField>
  );
}
