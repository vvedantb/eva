import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconAlertTriangle } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { EmptyState } from "@vvedantb/native-ui/primitives";
import type { ReactNode } from "react";
import { View } from "react-native";
import { useScheme } from "@/ui/theme";

export function StartupFailure({
  message,
  onRetry,
  footer,
}: {
  message: string;
  onRetry?: () => void;
  footer?: ReactNode;
}) {
  const scheme = useScheme();
  return (
    <View className="flex-1 items-center justify-center" style={{ backgroundColor: EVA_THEME[scheme].background }}>
      <EmptyState
        icon={IconAlertTriangle}
        title="Could not start Eva"
        description={message}
        action={onRetry ? <Button onPress={onRetry}>Try again</Button> : undefined}
      />
      {footer}
    </View>
  );
}
