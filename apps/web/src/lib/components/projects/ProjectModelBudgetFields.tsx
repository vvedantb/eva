import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import type { ReactNode } from "react";
import {
  api,
  findAIModelOption,
  normalizeAIModel,
  type AIModel,
  type Id,
} from "@eva/backend";
import { MAX_OPUS_TASK_CHOICES } from "@eva/shared/projectStatus";
import { MODEL_BUDGET_LABELS } from "@eva/shared/projectView";
import {
  REPLY_TRIAGE_LABELS,
  REPLY_TRIAGE_SETTINGS,
} from "@eva/shared/replyTriage";
import { patchLoadedQuery } from "@vvedantb/server";
import {
  ProviderIcon,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  toast,
} from "@vvedantb/ui";
import { IconMessages, IconStack2 } from "@tabler/icons-react";
import {
  FieldsSection,
  FIELD_TRIGGER_CLASS,
} from "@/lib/components/fields/FieldsSection";
import { useAvailableAiModels } from "@/lib/hooks/useAvailableAiModels";

/**
 * The project's model budget in its fields column: Eva's model, the model a
 * child task starts on when Eva names none, and how many Opus tasks run at
 * once; and whether Jev decides when Eva answers a group chat without
 * `@Eva` (prototype). The phone shows the same rows (`ProjectOverview`).
 */
export function ProjectModelBudgetFields({
  projectId,
  repoId,
  readOnly,
}: {
  projectId: Id<"projects">;
  repoId: Id<"githubRepos">;
  readOnly: boolean;
}) {
  const budget = useQuery(api.projects.getModelBudget, { id: projectId });
  const setBudget = useMutation(
    api.projects.setModelBudget,
  ).withOptimisticUpdate((localStore, fields) => {
    patchLoadedQuery(
      localStore,
      api.projects.getModelBudget,
      { id: projectId },
      (current) =>
        current && {
          coordinatorModel: normalizeAIModel(
            fields.coordinatorModel ?? current.coordinatorModel,
          ),
          taskModel: normalizeAIModel(fields.taskModel ?? current.taskModel),
          maxOpusTasks: fields.maxOpusTasks ?? current.maxOpusTasks,
          replyTriage: fields.replyTriage ?? current.replyTriage,
        },
    );
  });
  const coordinator = useAvailableAiModels(repoId, budget?.coordinatorModel);
  const task = useAvailableAiModels(repoId, budget?.taskModel);
  if (!budget) return null;

  const save = (
    fields: Omit<Parameters<typeof setBudget>[0], "id">,
  ) => {
    setBudget({ id: projectId, ...fields }).catch(() =>
      toast.error("Couldn't change the model budget"),
    );
  };

  return (
    <FieldsSection title={MODEL_BUDGET_LABELS.section}>
      <ModelField
        label={MODEL_BUDGET_LABELS.coordinatorModel}
        value={coordinator.model}
        options={coordinator.options}
        disabled={readOnly}
        onChange={(coordinatorModel) => save({ coordinatorModel })}
      />
      <ModelField
        label={MODEL_BUDGET_LABELS.taskModel}
        value={task.model}
        options={task.options}
        disabled={readOnly}
        onChange={(taskModel) => save({ taskModel })}
      />
      <Select
        disabled={readOnly}
        value={String(budget.maxOpusTasks)}
        onValueChange={(value) => {
          const maxOpusTasks = MAX_OPUS_TASK_CHOICES.find(
            (choice) => String(choice) === value,
          );
          if (maxOpusTasks !== undefined) save({ maxOpusTasks });
        }}
      >
        <SelectTrigger className={FIELD_TRIGGER_CLASS}>
          <FieldValue
            icon={<IconStack2 size={14} className="text-muted-foreground" />}
            label={MODEL_BUDGET_LABELS.maxOpusTasks}
            value={String(budget.maxOpusTasks)}
          />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>{MODEL_BUDGET_LABELS.maxOpusTasks}</SelectLabel>
            {MAX_OPUS_TASK_CHOICES.map((choice) => (
              <SelectItem key={choice} value={String(choice)}>
                {choice}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <Select
        disabled={readOnly}
        value={budget.replyTriage ? "on" : "off"}
        onValueChange={(value) => save({ replyTriage: value === "on" })}
      >
        <SelectTrigger className={FIELD_TRIGGER_CLASS}>
          <FieldValue
            icon={<IconMessages size={14} className="text-muted-foreground" />}
            label={REPLY_TRIAGE_LABELS.field}
            value={REPLY_TRIAGE_LABELS[budget.replyTriage ? "on" : "off"]}
          />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>{REPLY_TRIAGE_LABELS.field}</SelectLabel>
            {REPLY_TRIAGE_SETTINGS.map((setting) => (
              <SelectItem key={setting} value={setting}>
                {REPLY_TRIAGE_LABELS[setting]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </FieldsSection>
  );
}

function ModelField({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: AIModel;
  options: ReturnType<typeof useAvailableAiModels>["options"];
  disabled: boolean;
  onChange: (model: AIModel) => void;
}) {
  const selected = findAIModelOption(value);
  return (
    <Select
      disabled={disabled}
      value={value}
      onValueChange={(next) => {
        const option = options.find((entry) => entry.id === next);
        if (option) onChange(option.id);
      }}
    >
      <SelectTrigger className={FIELD_TRIGGER_CLASS}>
        <FieldValue
          icon={<ProviderIcon provider={selected.provider} size={14} />}
          label={label}
          value={selected.label}
        />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>{label}</SelectLabel>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              <span className="flex items-center gap-1.5">
                <ProviderIcon provider={option.provider} size={14} />
                {option.label}
              </span>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

function FieldValue({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <SelectValue>
      <span className="flex w-full items-center gap-1.5">
        {icon}
        <span className="text-muted-foreground">{label}</span>
        <span className="ml-auto">{value}</span>
      </span>
    </SelectValue>
  );
}
