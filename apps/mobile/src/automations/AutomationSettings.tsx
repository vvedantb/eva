import { api, DEFAULT_ISSUE_LABEL, normalizeAIModel, triggerHasEvent, USER_REPO_EVENTS, type AutomationTrigger, type Doc } from "@eva/backend";
import { toPickerAccounts } from "@eva/shared";
import {
  automationTriggerOf,
  createsTasks,
  describeCron,
  describeTrigger,
  localCronToUtc,
  repoEventTitle,
  triggerForKind,
  utcCronToLocal,
  withTriggerEvent,
} from "@eva/shared/automations";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { CRON_GUIDE_FIELDS, CRON_GUIDE_SYMBOLS, nextCronDate } from "@eva/shared/cronSchedule";
import { IconCopy, IconTrash } from "@tabler/icons-react-native";
import { SettingsField, SettingsSection, SettingsStack } from "@vvedantb/native-ui/layout";
import { Button, ConfirmDialog, Input, Textarea } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { useState } from "react";
import { Text, View } from "react-native";
import { ModelChip } from "@/chat/ModelChip";
import { OptionPillFrame } from "@/quickTasks/OptionChips";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { SwitchRow } from "@/ui/SwitchRow";
import { copyText } from "@/ui/copyText";
import { useScheme } from "@/ui/theme";

type Automation = Doc<"automations">;
type Fields = Omit<FunctionArgs<typeof api.automations.update>, "id">;
type Repo = Doc<"githubRepos">;

const TRIGGER_KINDS = [
  { value: "cron", label: "Schedule" },
  { value: "event", label: "Event" },
] satisfies ReadonlyArray<{ value: AutomationTrigger["kind"]; label: string }>;

/**
 * The web automation's Settings tab (`SettingsForm`, `SystemAutomationSettings`):
 * a custom automation edits its trigger (schedule or events), title, prompt,
 * behaviour, email, model and account, and can be deleted; a built-in one
 * (`systemKey`) edits only its schedule or issue label, the alert webhook's
 * secret, its task and email switches and its model, and can be uninstalled.
 * Each change saves at once (`automations.update`), as the web; text fields
 * save when editing ends. `onRemoved` runs after a delete or an uninstall.
 */
export function AutomationSettings({ automation, repo, onRemoved }: { automation: Automation; repo: Repo; onRemoved: () => void }) {
  const update = useMutation(api.automations.update);
  const commit = (fields: Fields) => {
    update({ id: automation._id, ...fields }).then(
      () => toast.success("Saved", { id: "automation-saved" }),
      () => toast.error("Couldn't save changes", { id: "automation-saved" }),
    );
  };
  return automation.systemKey === undefined ? (
    <CustomSettings automation={automation} repo={repo} commit={commit} onRemoved={onRemoved} />
  ) : (
    <SystemSettings automation={automation} systemKey={automation.systemKey} repo={repo} commit={commit} onRemoved={onRemoved} />
  );
}

function CustomSettings({
  automation,
  repo,
  commit,
  onRemoved,
}: {
  automation: Automation;
  repo: Repo;
  commit: (fields: Fields) => void;
  onRemoved: () => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const siblings = useQuery(api.githubRepos.listSiblingApps, { repoId: repo._id });
  const isMonorepo = repo.parentRepoId !== undefined || (siblings?.length ?? 0) > 0;
  const remove = useMutation(api.automations.remove);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const trigger = automationTriggerOf(automation);
  const deleteAutomation = () => {
    remove({ id: automation._id }).then(
      () => {
        toast.success("Automation deleted", { id: "automation-delete" });
        onRemoved();
      },
      () => toast.error("Couldn't delete automation", { id: "automation-delete" }),
    );
  };
  return (
    <SettingsStack>
      <SettingsSection
        title="Trigger"
        description={trigger.kind === "cron" ? "Runs on a schedule." : "Runs each time one of these events happens in this repo."}
      >
        <SegmentedTabs
          value={trigger.kind}
          options={TRIGGER_KINDS}
          onChange={(kind) => {
            if (kind !== trigger.kind) commit({ trigger: triggerForKind(kind) });
          }}
        />
        {trigger.kind === "event" && trigger.events.includes("issue_labeled") ? (
          <IssueLabelField trigger={trigger} onChange={(next) => commit({ trigger: next })} />
        ) : null}
      </SettingsSection>
      {trigger.kind === "event" ? (
        <SettingsSection title="Runs when" bodyVariant="list">
          {USER_REPO_EVENTS.map((event) => {
            const on = trigger.events.includes(event);
            return (
              <SwitchRow
                key={event}
                title={repoEventTitle(event)}
                checked={on}
                disabled={on && trigger.events.length === 1}
                onCheckedChange={(next) => commit({ trigger: withTriggerEvent(trigger, event, next) })}
              />
            );
          })}
        </SettingsSection>
      ) : (
        <CronField cronSchedule={automation.cronSchedule} onSave={(cronSchedule) => commit({ cronSchedule })} />
      )}
      <SettingsSection title="Description">
        <CommitField
          label="Title"
          placeholder="Automation title"
          value={automation.title}
          onCommit={(title) => commit({ title })}
        />
        <CommitField
          label="Prompt"
          placeholder="Describe what this automation should do..."
          value={automation.description}
          multiline
          onCommit={(description) => commit({ description })}
        />
      </SettingsSection>
      <SettingsSection title="Behaviour" bodyVariant="list">
        {isMonorepo ? (
          <SwitchRow
            title="Share across apps"
            description="Show and run this automation from every app in the monorepo."
            checked={automation.shared === true}
            onCheckedChange={(shared) => commit({ contextRepoId: repo._id, shared })}
          />
        ) : null}
        <SwitchRow
          title="Report only"
          description="Analyze and report without making code changes, branches, or PRs."
          checked={automation.readOnly === true}
          onCheckedChange={(readOnly) => commit(readOnly ? { readOnly: true } : { readOnly: false, actionsEnabled: false })}
        />
        {automation.readOnly === true ? (
          <SwitchRow
            title="Actions"
            description="Parse findings into actionable items you can convert to tasks."
            checked={automation.actionsEnabled === true}
            onCheckedChange={(actionsEnabled) => commit({ actionsEnabled })}
          />
        ) : null}
        <EmailRows automation={automation} commit={commit} />
      </SettingsSection>
      <ModelSection automation={automation} repo={repo} commit={commit} />
      <SettingsSection title="Delete automation" description="Permanently remove this automation and all its run history.">
        <View className="items-end">
          <Button
            size="sm"
            variant="destructive"
            fullWidth={false}
            leftIcon={<IconTrash size={14} color={theme.destructiveForeground} />}
            onPress={() => setConfirmDelete(true)}
          >
            Delete
          </Button>
        </View>
      </SettingsSection>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete Automation"
        description={`Are you sure you want to delete ${automation.title}? This will permanently delete the automation, its cron schedule, and all run history. This action cannot be undone.`}
        confirmLabel="Delete Automation"
        variant="destructive"
        onConfirm={deleteAutomation}
      />
    </SettingsStack>
  );
}

function SystemSettings({
  automation,
  systemKey,
  repo,
  commit,
  onRemoved,
}: {
  automation: Automation;
  systemKey: string;
  repo: Repo;
  commit: (fields: Fields) => void;
  onRemoved: () => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const uninstall = useMutation(api.automations.uninstallSystemAutomation);
  const trigger = automationTriggerOf(automation);
  const tasks = createsTasks(trigger);
  return (
    <SettingsStack>
      {trigger.kind === "cron" ? (
        <CronField cronSchedule={automation.cronSchedule} onSave={(cronSchedule) => commit({ cronSchedule })} />
      ) : (
        <SettingsSection title="Trigger" description={describeTrigger(trigger) ?? undefined}>
          {triggerHasEvent(trigger, "issue_labeled") ? (
            <IssueLabelField trigger={trigger} onChange={(next) => commit({ trigger: next })} />
          ) : triggerHasEvent(trigger, "production_alert") ? (
            <AlertWebhookFields automation={automation} />
          ) : (
            <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
              Runs automatically; there is no schedule to set.
            </Text>
          )}
        </SettingsSection>
      )}
      <SettingsSection title="Prompt">
        <Text selectable className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground, lineHeight: 20 }}>
          {automation.description}
        </Text>
      </SettingsSection>
      {tasks || trigger.kind === "cron" ? (
        <SettingsSection title="Behaviour" bodyVariant="list">
          {tasks ? (
            <SwitchRow
              title="Start tasks automatically"
              description="Start each new task as soon as it is created. When off, tasks wait in To do for someone to start them."
              checked={automation.autoStartTasks !== false}
              onCheckedChange={(autoStartTasks) => commit({ autoStartTasks })}
            />
          ) : null}
          {trigger.kind === "cron" ? <EmailRows automation={automation} commit={commit} /> : null}
        </SettingsSection>
      ) : null}
      <ModelSection automation={automation} repo={repo} commit={commit} />
      <SettingsSection
        title="Uninstall"
        description="Remove this automation from the app. Reinstalling it from the Automations Hub brings its run history back."
      >
        <View className="items-end">
          <Button
            size="sm"
            variant="destructive"
            fullWidth={false}
            onPress={() =>
              uninstall({ repoId: repo._id, key: systemKey }).then(onRemoved, () =>
                toast.error("Couldn't uninstall automation", { id: "automation-saved" }),
              )
            }
          >
            Uninstall
          </Button>
        </View>
      </SettingsSection>
      <Text className="font-instrument-sans px-1 text-xs" style={{ color: theme.mutedForeground, lineHeight: 18 }}>
        {`This automation is built into eva. Its title, prompt, trigger and report-only mode are managed by eva; ${
          trigger.kind === "cron" ? "the schedule and model are yours to change." : "the model is yours to change."
        }`}
      </Text>
    </SettingsStack>
  );
}

function EmailRows({ automation, commit }: { automation: Automation; commit: (fields: Fields) => void }) {
  return (
    <>
      <SwitchRow
        title="Send email"
        description="Email this automation's run summary to the repo's team when a run succeeds."
        checked={automation.sendEmail === true}
        onCheckedChange={(sendEmail) => commit({ sendEmail })}
      />
      {automation.sendEmail === true ? (
        <SwitchRow
          title="Review before sending"
          description="Keep each email as a draft on its run until you edit and send it."
          checked={automation.emailAutoSend !== true}
          onCheckedChange={(review) => commit({ emailAutoSend: !review })}
        />
      ) : null}
    </>
  );
}

function ModelSection({ automation, repo, commit }: { automation: Automation; repo: Repo; commit: (fields: Fields) => void }) {
  const accounts = toPickerAccounts(useQuery(api.userProviderAccounts.listForAutomationOwner, { automationId: automation._id }) ?? []);
  return (
    <SettingsSection title="Model">
      <View className="flex-row">
        <OptionPillFrame>
          <ModelChip
            repoId={repo._id}
            model={normalizeAIModel(automation.model ?? repo.defaultModel)}
            traits={{
              effortLevel: automation.reasoningLevel ?? repo.defaultReasoningLevel,
              thinkingEnabled: automation.thinkingEnabled ?? repo.defaultThinkingEnabled,
              use1mContext: automation.use1mContext ?? repo.defaultUse1mContext,
              fastMode: automation.fastMode ?? repo.defaultFastMode,
            }}
            onModelChange={(model) => commit({ model })}
            onTraitsChange={(partial) =>
              commit({
                reasoningLevel: partial.effortLevel,
                thinkingEnabled: partial.thinkingEnabled,
                use1mContext: partial.use1mContext,
                fastMode: partial.fastMode,
              })
            }
            account={{
              accounts,
              value: automation.providerAccountId ?? null,
              onChange: (providerAccountId) => commit({ providerAccountId }),
            }}
          />
        </OptionPillFrame>
      </View>
    </SettingsSection>
  );
}

/**
 * The web `CronScheduleCard` for a saved schedule: the cron in the phone's
 * timezone, the plain-words reading above it, saved in UTC when editing ends
 * and only when it changed. With `allowManual` (Snapshots), an empty field
 * is "manual": no schedule, "Manual only" above it.
 */
export function CronField({
  cronSchedule,
  onSave,
  allowManual = false,
}: {
  cronSchedule: string;
  onSave: (cronSchedule: string) => void;
  allowManual?: boolean;
}) {
  const theme = EVA_THEME[useScheme()];
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? cronSchedule;
  const manual = allowManual && (shown === "manual" || shown.trim() === "");
  const reading = shown && !manual ? describeCron(shown) : null;
  const nextAt = shown && !manual ? nextCronDate(shown) : null;
  return (
    <SettingsSection title="Cron Schedule">
      <SettingsField
        label="Schedule (cron expression, your timezone)"
        description={`Times are in your local timezone. Examples: 0 6 * * * (daily at 6am), 0 6 * * 1 (weekly Monday at 6am), 0 */6 * * * (every 6 hours)${allowManual ? ". Leave empty for manual only." : ""}`}
      >
        {manual ? (
          <View className="rounded-xl px-3 py-2" style={{ backgroundColor: theme.muted }}>
            <Text className="font-instrument-sans text-center text-sm" style={{ color: theme.mutedForeground }}>
              Manual only
            </Text>
          </View>
        ) : null}
        {reading ? (
          <View className="rounded-xl px-3 py-2" style={{ backgroundColor: theme.muted }}>
            <Text className="font-instrument-sans-medium text-center text-base" style={{ color: reading.valid ? theme.foreground : theme.mutedForeground }}>
              {reading.valid ? reading.text : reading.partial ? "Type a cron expression..." : "Invalid cron expression"}
            </Text>
            {reading.valid && nextAt ? (
              <Text className="font-instrument-sans text-center text-xs" style={{ color: theme.mutedForeground }}>
                next at {nextAt}
              </Text>
            ) : null}
          </View>
        ) : null}
        <Input
          accessibilityLabel="Cron schedule"
          placeholder={allowManual ? "0 6 * * * (leave empty for manual)" : "0 6 * * *"}
          autoCapitalize="none"
          autoCorrect={false}
          className="text-center font-mono"
          value={manual && shown === "manual" ? "" : utcCronToLocal(shown)}
          onChangeText={(raw) => setDraft(allowManual && !raw ? "manual" : localCronToUtc(raw))}
          onEndEditing={() => {
            const next = (draft ?? "").trim() || (allowManual ? "manual" : "");
            setDraft(null);
            if (draft !== null && next !== cronSchedule) onSave(next);
          }}
        />
      </SettingsField>
      <CronGuide />
    </SettingsSection>
  );
}

function CronGuide() {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="gap-2 rounded-xl p-3" style={{ backgroundColor: theme.muted }}>
      <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.mutedForeground, fontWeight: "500" }}>
        Cron format reference
      </Text>
      <Text className="font-mono text-xs" style={{ color: theme.mutedForeground, lineHeight: 18 }}>
        {CRON_GUIDE_FIELDS.join("\n")}
      </Text>
      <View className="gap-1">
        {CRON_GUIDE_SYMBOLS.map(([symbol, meaning]) => (
          <View key={symbol} className="flex-row gap-3">
            <Text className="font-mono w-16 text-xs" style={{ color: theme.foreground }}>
              {symbol}
            </Text>
            <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
              {meaning}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function IssueLabelField({
  trigger,
  onChange,
}: {
  trigger: Extract<AutomationTrigger, { kind: "event" }>;
  onChange: (next: AutomationTrigger) => void;
}) {
  const current = trigger.label ?? DEFAULT_ISSUE_LABEL;
  return (
    <CommitField
      label="Issue label"
      description="Adding this label to a GitHub issue fires the automation."
      placeholder={DEFAULT_ISSUE_LABEL}
      value={current}
      onCommit={(raw) => {
        const next = raw.trim() || DEFAULT_ISSUE_LABEL;
        if (next !== current) onChange({ ...trigger, label: next });
      }}
    />
  );
}

function CommitField({
  label,
  description,
  placeholder,
  value,
  multiline,
  onCommit,
}: {
  label: string;
  description?: string;
  placeholder: string;
  value: string;
  multiline?: boolean;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const end = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  const Field = multiline ? Textarea : Input;
  return (
    <SettingsField label={label} description={description}>
      <Field
        accessibilityLabel={label}
        placeholder={placeholder}
        value={draft ?? value}
        onChangeText={setDraft}
        onEndEditing={end}
        className={multiline ? "min-h-32" : undefined}
      />
    </SettingsField>
  );
}

function AlertWebhookFields({ automation }: { automation: Automation }) {
  const webhook = useQuery(api.automations.getAlertWebhook, { id: automation._id });
  const rotate = useMutation(api.automations.rotateAlertSecret);
  const [freshSecret, setFreshSecret] = useState<string | null>(null);
  if (!webhook) return null;
  const generate = () => {
    rotate({ id: automation._id }).then(setFreshSecret, () => toast.error("Couldn't create a secret"));
  };
  return (
    <View className="gap-5">
      <CopyField
        label="Webhook URL"
        value={webhook.url ?? "Not available: the backend site URL is not set."}
        copyable={webhook.url !== null}
        description="In Axiom, add a Custom webhook notifier with this URL and the default template. Attach the notifier to the monitors that should open tasks."
      />
      {freshSecret === null ? (
        <SettingsField
          label="Secret"
          description={
            webhook.hasSecret
              ? "A secret is set. A new one replaces it, and the old one stops working at once."
              : "Axiom must send a secret with each alert. Create one, then add it to the notifier."
          }
        >
          <View className="flex-row">
            <Button size="sm" variant="secondary" fullWidth={false} onPress={generate}>
              {webhook.hasSecret ? "Replace secret" : "Create secret"}
            </Button>
          </View>
        </SettingsField>
      ) : (
        <CopyField
          label="Secret"
          value={`Bearer ${freshSecret}`}
          copyable
          description="Add a header named Authorization with this value to the notifier. Copy it now: Eva shows it only once."
        />
      )}
    </View>
  );
}

function CopyField({ label, value, copyable, description }: { label: string; value: string; copyable: boolean; description: string }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <SettingsField label={label} description={description}>
      <View className="flex-row items-center gap-2">
        <View className="min-w-0 flex-1">
          <Input accessibilityLabel={label} editable={false} selectTextOnFocus value={value} className="font-mono text-xs" />
        </View>
        {copyable ? (
          <Button
            size="sm"
            variant="secondary"
            fullWidth={false}
            accessibilityLabel={`Copy ${label}`}
            leftIcon={<IconCopy size={14} color={theme.secondaryForeground} />}
            onPress={() => copyText(value).then(() => toast.success("Copied", { id: "automation-copy" }))}
          >
            Copy
          </Button>
        ) : null}
      </View>
    </SettingsField>
  );
}
