import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { ROUTINES_EMPTY_LABEL, routineStartLabel, routineTitle } from "@eva/shared/projectView";
import { IconCalendarRepeat } from "@tabler/icons-react-native";
import { Button, CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { FlatList, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * A project's Routines tab, as the web `ProjectRoutinesPanel`: its scheduled
 * tasks, soonest first. Cancel ends the schedule and the task. The trailing
 * slot holds Cancel; a later on/off switch sits there.
 */
export function ProjectRoutines({ projectId }: { projectId: Id<"projects"> }) {
  const theme = EVA_THEME[useScheme()];
  const routines = useQuery(api.projects.listScheduledTasks, { projectId });
  const cancel = useMutation(api.projects.cancelScheduledTask);
  if (routines === undefined) return <CenteredSpinner label="Loading routines" />;
  if (routines.length === 0) return <EmptyState icon={IconCalendarRepeat} title={ROUTINES_EMPTY_LABEL} />;
  return (
    <FlatList
      data={routines}
      keyExtractor={(routine) => routine.taskId}
      contentContainerStyle={{ gap: 8, padding: 12 }}
      renderItem={({ item: routine }) => (
        <View className="flex-row items-center gap-3 rounded-2xl p-3" style={{ backgroundColor: theme.secondary }}>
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
      )}
    />
  );
}
