import { api, findAIModelOption, getVisibleAIModelOptions, type AIModel, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { MAX_OPUS_TASK_CHOICES } from "@eva/shared/projectStatus";
import { MODEL_BUDGET_LABELS } from "@eva/shared/projectView";
import { REPLY_TRIAGE_LABELS, REPLY_TRIAGE_SETTINGS } from "@eva/shared/replyTriage";
import { IconMessages, IconStack2 } from "@tabler/icons-react-native";
import { ProviderIcon } from "@vvedantb/native-ui/brand";
import { SheetRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { FooterSheet } from "@/chat/ComposerFooter";
import { FieldGroup, FieldRow } from "@/ui/FieldRows";
import { useScheme } from "@/ui/theme";

type Sheet = "coordinatorModel" | "taskModel" | "maxOpusTasks" | "replyTriage";

/**
 * The web project fields' model budget (`ProjectModelBudgetFields`) as field
 * rows: Eva's model, the model a child task starts on when Eva names none,
 * how many Opus tasks run at once, and whether Jev decides when Eva answers
 * a group chat without `@Eva` (prototype). Each row opens a bottom sheet and
 * writes `projects.setModelBudget`. An archived project reads only.
 */
export function ProjectModelBudget({
  projectId,
  repoId,
  readOnly,
}: {
  projectId: Id<"projects">;
  repoId: Id<"githubRepos">;
  readOnly: boolean;
}) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  const budget = useQuery(api.projects.getModelBudget, { id: projectId });
  const setBudget = useMutation(api.projects.setModelBudget);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  if (!budget) return null;

  const coordinator = findAIModelOption(budget.coordinatorModel);
  const task = findAIModelOption(budget.taskModel);
  const triage = budget.replyTriage ? "on" : "off";
  const openSheet = (next: Sheet) => (readOnly ? undefined : () => setSheet(next));
  const save = (fields: Omit<Parameters<typeof setBudget>[0], "id">) => {
    setSheet(null);
    setBudget({ id: projectId, ...fields }).catch(() => toast.error("Couldn't change the model budget"));
  };
  const sheetOpener = (key: Sheet) => (open: boolean) => setSheet(open ? key : null);

  return (
    <>
      <FieldGroup title={MODEL_BUDGET_LABELS.section}>
        <FieldRow
          label={MODEL_BUDGET_LABELS.coordinatorModel}
          icon={<ProviderIcon provider={coordinator.provider} size={16} />}
          value={`${MODEL_BUDGET_LABELS.coordinatorModel} · ${coordinator.label}`}
          onPress={openSheet("coordinatorModel")}
        />
        <FieldRow
          label={MODEL_BUDGET_LABELS.taskModel}
          icon={<ProviderIcon provider={task.provider} size={16} />}
          value={`${MODEL_BUDGET_LABELS.taskModel} · ${task.label}`}
          onPress={openSheet("taskModel")}
        />
        <FieldRow
          label={MODEL_BUDGET_LABELS.maxOpusTasks}
          icon={<IconStack2 size={16} color={muted} />}
          value={`${MODEL_BUDGET_LABELS.maxOpusTasks} · ${budget.maxOpusTasks}`}
          onPress={openSheet("maxOpusTasks")}
        />
        <FieldRow
          label={REPLY_TRIAGE_LABELS.field}
          icon={<IconMessages size={16} color={muted} />}
          value={`${REPLY_TRIAGE_LABELS.field} · ${REPLY_TRIAGE_LABELS[triage]}`}
          onPress={openSheet("replyTriage")}
        />
      </FieldGroup>
      <ModelSheet
        open={sheet === "coordinatorModel"}
        onOpenChange={sheetOpener("coordinatorModel")}
        title={MODEL_BUDGET_LABELS.coordinatorModel}
        repoId={repoId}
        current={coordinator.id}
        onPick={(coordinatorModel) => save({ coordinatorModel })}
      />
      <ModelSheet
        open={sheet === "taskModel"}
        onOpenChange={sheetOpener("taskModel")}
        title={MODEL_BUDGET_LABELS.taskModel}
        repoId={repoId}
        current={task.id}
        onPick={(taskModel) => save({ taskModel })}
      />
      <FooterSheet
        open={sheet === "maxOpusTasks"}
        onOpenChange={sheetOpener("maxOpusTasks")}
        title={MODEL_BUDGET_LABELS.maxOpusTasks}
      >
        {MAX_OPUS_TASK_CHOICES.map((choice) => (
          <SheetRow
            key={choice}
            title={String(choice)}
            active={budget.maxOpusTasks === choice}
            onPress={() => save({ maxOpusTasks: choice })}
          />
        ))}
      </FooterSheet>
      <FooterSheet open={sheet === "replyTriage"} onOpenChange={sheetOpener("replyTriage")} title={REPLY_TRIAGE_LABELS.field}>
        {REPLY_TRIAGE_SETTINGS.map((setting) => (
          <SheetRow
            key={setting}
            title={REPLY_TRIAGE_LABELS[setting]}
            active={triage === setting}
            onPress={() => save({ replyTriage: setting === "on" })}
          />
        ))}
      </FooterSheet>
    </>
  );
}

function ModelSheet({
  open,
  onOpenChange,
  title,
  repoId,
  current,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  repoId: Id<"githubRepos">;
  current: AIModel;
  onPick: (model: AIModel) => void;
}) {
  const availability = useQuery(api.githubRepos.getProviderAvailability, { repoId });
  return (
    <FooterSheet open={open} onOpenChange={onOpenChange} title={title}>
      {getVisibleAIModelOptions(availability, current).map((option) => (
        <SheetRow
          key={option.id}
          leading={<ProviderIcon provider={option.provider} size={20} />}
          title={option.label}
          active={option.id === current}
          onPress={() => onPick(option.id)}
        />
      ))}
    </FooterSheet>
  );
}
