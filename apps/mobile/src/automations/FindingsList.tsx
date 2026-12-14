import { api, type Doc } from "@eva/backend";
import {
  defaultSelectedIds,
  effectiveSeverity,
  isLikelyDuplicate,
  isSelected,
  overridesForClear,
  overridesForSelectAll,
  sortFindings,
  toggleOverride,
  type Finding,
  type FindingSeverity,
} from "@eva/shared/automationFindings";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChevronDown, IconChevronRight, IconExternalLink } from "@tabler/icons-react-native";
import { Button, Checkbox } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

const SEVERITY_TONES: Record<FindingSeverity, string> = {
  critical: "#ef4444",
  high: "#f97316",
  medium: "#eab308",
  low: "#3b82f6",
};

/**
 * The web run's findings (`FindingsList`, shown when the automation's Actions
 * are on): worst first, the severe ones ticked unless already a task or a
 * likely duplicate (`@eva/shared/automationFindings`), Select all, each finding
 * opening to its description, files and suggested fix, and Create Tasks or
 * Create & Run for the ticked ones (`automations.createTasksFromFindings`).
 */
export function FindingsList({ run }: { run: Doc<"automationRuns"> }) {
  const theme = EVA_THEME[useScheme()];
  const findings = run.findings ?? [];
  const [overrides, setOverrides] = useState<ReadonlySet<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const createTasks = useMutation(api.automations.createTasksFromFindings);
  const defaults = defaultSelectedIds(findings);
  const sorted = sortFindings(findings);
  const selectableIds = sorted.filter((finding) => !finding.taskId).map((finding) => finding.id);
  const selectedIds = selectableIds.filter((id) => isSelected(id, defaults, overrides));
  const allSelected = selectableIds.length > 0 && selectedIds.length === selectableIds.length;

  const create = (autoRun: boolean) => {
    const count = selectedIds.length;
    if (count === 0) return;
    const plural = count === 1 ? "" : "s";
    const id = autoRun ? "findings-create-run" : "findings-create-tasks";
    setCreating(true);
    createTasks({ runId: run._id, findingIds: selectedIds, autoRun })
      .then(() => {
        toast.success(autoRun ? `Created and started ${count} task${plural}` : `Created ${count} task${plural}`, { id });
        setOverrides(new Set());
      })
      .catch(() => toast.error(autoRun ? "Couldn't create and run tasks" : "Couldn't create tasks", { id }))
      .then(() => setCreating(false));
  };

  return (
    <View className="gap-2">
      {selectableIds.length > 0 ? (
        <View className="min-h-11 flex-row items-center gap-2">
          <View className="size-11 items-center justify-center">
            <Checkbox
              checked={allSelected}
              onCheckedChange={() =>
                setOverrides(allSelected ? overridesForClear(selectableIds, defaults) : overridesForSelectAll(selectableIds, defaults))
              }
              accessibilityLabel={`Select all ${selectableIds.length} findings`}
            />
          </View>
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            {`Select all (${selectableIds.length})`}
          </Text>
        </View>
      ) : null}
      {sorted.map((finding) => (
        <FindingRow
          key={finding.id}
          finding={finding}
          selected={isSelected(finding.id, defaults, overrides)}
          onToggle={() => setOverrides(toggleOverride(overrides, finding.id))}
        />
      ))}
      {selectedIds.length > 0 ? (
        <View className="flex-row flex-wrap gap-2 pt-2">
          <Button size="sm" variant="outline" fullWidth={false} loading={creating} disabled={creating} onPress={() => create(false)}>
            {`Create Tasks (${selectedIds.length})`}
          </Button>
          <Button size="sm" fullWidth={false} loading={creating} disabled={creating} onPress={() => create(true)}>
            {`Create & Run (${selectedIds.length})`}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function FindingRow({ finding, selected, onToggle }: { finding: Finding; selected: boolean; onToggle: () => void }) {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  const [open, setOpen] = useState(false);
  const severity = effectiveSeverity(finding);
  const tone = SEVERITY_TONES[severity];
  const taskId = finding.taskId;
  const duplicateOf = isLikelyDuplicate(finding) ? finding.triage : undefined;
  const Chevron = open ? IconChevronDown : IconChevronRight;
  return (
    <View className="overflow-hidden rounded-xl" style={{ backgroundColor: withAlpha(theme.muted, 0.6) }}>
      <View className="min-h-12 flex-row items-center gap-2 px-2">
        <View className="size-11 items-center justify-center">
          <Checkbox
            checked={taskId !== undefined || selected}
            disabled={taskId !== undefined}
            onCheckedChange={onToggle}
            accessibilityLabel={`Select finding: ${finding.title}`}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          className="min-h-11 min-w-0 flex-1 flex-row items-center gap-2 active:opacity-70"
        >
          <Chevron size={14} color={theme.mutedForeground} />
          <View className="rounded-md px-1.5 py-0.5" style={{ backgroundColor: withAlpha(tone, 0.15) }}>
            <Text className="font-instrument-sans-medium text-xs" style={{ color: tone, fontWeight: "500" }}>
              {severity}
            </Text>
          </View>
          <Text numberOfLines={1} className="font-instrument-sans-medium min-w-0 flex-1 text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
            {finding.title}
          </Text>
        </Pressable>
        {taskId !== undefined ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push({ pathname: "/quick-task/[taskId]", params: { taskId } })}
            hitSlop={8}
            className="flex-row items-center gap-1 pr-1 active:opacity-70"
          >
            <IconExternalLink size={12} color={theme.primary} />
            <Text className="font-instrument-sans text-xs" style={{ color: theme.primary }}>
              Task created
            </Text>
          </Pressable>
        ) : null}
      </View>
      {duplicateOf?.duplicateOfTaskId !== undefined && duplicateOf.duplicateOfNumId !== undefined ? (
        <Text
          accessibilityRole="link"
          onPress={() => {
            const duplicateId = duplicateOf.duplicateOfTaskId;
            if (duplicateId) router.push({ pathname: "/quick-task/[taskId]", params: { taskId: duplicateId } });
          }}
          className="font-instrument-sans pb-2 pl-14 pr-3 text-xs"
          style={{ color: theme.mutedForeground }}
        >
          Looks like task <Text style={{ color: theme.primary }}>{`#${duplicateOf.duplicateOfNumId}`}</Text>
        </Text>
      ) : null}
      {open ? (
        <View className="gap-2 pb-3 pl-14 pr-3">
          <Text selectable className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
            {finding.description}
          </Text>
          {finding.filePaths && finding.filePaths.length > 0 ? (
            <View className="gap-1">
              <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.mutedForeground, fontWeight: "500" }}>
                Files
              </Text>
              <View className="flex-row flex-wrap gap-1">
                {finding.filePaths.map((path) => (
                  <Text key={path} selectable className="rounded px-1.5 py-0.5 font-mono text-xs" style={{ color: theme.foreground, backgroundColor: theme.muted }}>
                    {path}
                  </Text>
                ))}
              </View>
            </View>
          ) : null}
          {finding.suggestedFix ? (
            <View className="gap-1">
              <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.mutedForeground, fontWeight: "500" }}>
                Suggested Fix
              </Text>
              <Text selectable className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
                {finding.suggestedFix}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
