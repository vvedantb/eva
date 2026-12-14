import { EVA_THEME } from "@eva/shared/evaTheme";
import { Button } from "@vvedantb/native-ui/button";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/** A settings section's footer: "Unsaved changes" while the draft differs, then its Save button. */
export function SaveFooter({ dirty, saving, label, onSave }: { dirty: boolean; saving: boolean; label: string; onSave: () => void }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <View className="flex-row items-center justify-end gap-3">
      {dirty ? (
        <Text className="font-instrument-sans text-xs" style={{ color: muted }}>
          Unsaved changes
        </Text>
      ) : null}
      <Button size="sm" fullWidth={false} loading={saving} disabled={saving || !dirty} onPress={onSave}>
        {label}
      </Button>
    </View>
  );
}
