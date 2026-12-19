import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconAlertTriangle, IconHelpCircle } from "@tabler/icons-react-native";
import { LoadingState, StatusDot, type StatusTone } from "@vvedantb/native-ui/primitives";
import { useIsFocused } from "expo-router";
import { View } from "react-native";
import { useScheme } from "@/ui/theme";

export function AwaitingAnswerMark() {
  const scheme = useScheme();
  return (
    <IconHelpCircle
      size={18}
      strokeWidth={2}
      color={EVA_THEME[scheme].warning}
      accessibilityLabel="Waiting for your answer"
    />
  );
}

export function NeedsYouMark({ size = 14 }: { size?: number }) {
  const scheme = useScheme();
  return <IconAlertTriangle size={size} strokeWidth={2} color={EVA_THEME[scheme].warning} accessibilityLabel="Needs you" />;
}

export function WorkingMark() {
  const focused = useIsFocused();
  return <LoadingState label="Working" size="sm" colors={WORKING_COLORS} paused={!focused} />;
}

const WORKING_COLORS: readonly [string, string, string] = ["#8B3FB8", "#6f61c8", "#3B7DD8"];

export function RowStatus({
  awaitingAnswer,
  working,
  tone,
}: {
  awaitingAnswer: boolean;
  working: boolean;
  tone: StatusTone;
}) {
  return (
    <View className="w-[18px] items-center">
      {awaitingAnswer ? <AwaitingAnswerMark /> : working ? <WorkingMark /> : <StatusDot tone={tone} size="md" />}
    </View>
  );
}
