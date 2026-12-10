import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  ROUTINE_LAST_RUN_FAILED_LABEL,
  ROUTINES_EMPTY_LABEL,
  recurringRoutineLabel,
  routineStartLabel,
  routineTitle,
} from "@eva/shared/projectView";
import { IconCalendarRepeat, IconDots, IconTrash } from "@tabler/icons-react-native";
import { Button, CenteredSpinner, EmptyState, MenuSheet, SheetRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SettingsSwitch } from "@/settings/SettingsSwitch";
import { useScheme } from "@/ui/theme";

type RecurringRoutine = FunctionReturnType<typeof api.projects.listRoutines>[number];

const ROW_CLASS = "flex-row items-center gap-3 rounded-2xl p-3";

/**
 * A project's Routines tab, as the web `ProjectRoutinesPanel`: its scheduled
 * tasks, soonest first (Cancel ends the schedule and the task), then its
 * recurring routines (an on/off switch and Delete in the ⋯ menu).
 */
export function ProjectRoutines({ projectId }: { projectId: Id<"projects"> }) {
  const theme = EVA_THEME[useScheme()];
  const scheduled = useQuery(api.projects.listScheduledTasks, { projectId });
  const recurring = useQuery(api.projects.listRoutines, { projectId });
  const cancel = useMutation(api.projects.cancelScheduledTask);
  if (scheduled === undefined || recurring === undefined) return <CenteredSpinner label="Loading routines" />;
  if (scheduled.length === 0 && recurring.length === 0) {
    return <EmptyState icon={IconCalendarRepeat} title={ROUTINES_EMPTY_LABEL} />;
  }
  return (
    <ScrollView contentContainerStyle={{ gap: 8, padding: 12 }}>
      {scheduled.map((routine) => (
        <View key={routine.taskId} className={ROW_CLASS} style={{ backgroundColor: theme.secondary }}>
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-sm" style={{ color: theme.foreground }}>
              {routineTitle(routine)}
            </Text>
            <Text className="text-xs" style={{ color: theme.mutedForeground }}>
              {routineStartLabel(routine.scheduledAt)}
            </Text>
          </View>
          <Button
            variant="ghost"
            size="sm"
            onPress={() => void cancel({ taskId: routine.taskId }).catch(() => toast.error("Couldn't cancel the routine"))}
          >
            Cancel
          </Button>
        </View>
      ))}
      {recurring.map((routine) => (
        <RecurringRoutineRow key={routine.id} routine={routine} />
      ))}
    </ScrollView>
  );
}

function RecurringRoutineRow({ routine }: { routine: RecurringRoutine }) {
  const theme = EVA_THEME[useScheme()];
  const setEnabled = useMutation(api.projects.setRoutineEnabled);
  const remove = useMutation(api.projects.deleteRoutine);
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <View className={ROW_CLASS} style={{ backgroundColor: theme.secondary }}>
      <View className="min-w-0 flex-1">
        <Text
          numberOfLines={1}
          className="text-sm"
          style={{ color: routine.enabled ? theme.foreground : theme.mutedForeground }}
        >
          {routine.title}
        </Text>
        <Text className="text-xs" style={{ color: theme.mutedForeground }}>
          {recurringRoutineLabel(routine)}
          {routine.lastOutcome === "failed" ? (
            <Text style={{ color: theme.destructive }}>{` · ${ROUTINE_LAST_RUN_FAILED_LABEL}`}</Text>
          ) : null}
        </Text>
      </View>
      <SettingsSwitch
        checked={routine.enabled}
        label={routine.title}
        onCheckedChange={(enabled) =>
          void setEnabled({ routineId: routine.id, enabled }).catch(() =>
            toast.error(enabled ? "Couldn't turn the routine on" : "Couldn't turn the routine off"),
          )
        }
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Routine options"
        onPress={() => setMenuOpen(true)}
        hitSlop={6}
        className="size-8 items-center justify-center rounded-lg active:opacity-70"
      >
        <IconDots size={16} color={theme.mutedForeground} />
      </Pressable>
      <MenuSheet open={menuOpen} onOpenChange={setMenuOpen} title={routine.title}>
        <SheetRow
          icon={IconTrash}
          title="Delete"
          danger
          onPress={() => {
            setMenuOpen(false);
            void remove({ routineId: routine.id }).catch(() => toast.error("Couldn't delete the routine"));
          }}
        />
      </MenuSheet>
    </View>
  );
}
