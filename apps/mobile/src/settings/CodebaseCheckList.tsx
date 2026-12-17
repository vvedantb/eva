import { EVA_THEME } from "@eva/shared/evaTheme";
import { SectionLabel } from "@vvedantb/native-ui/layout";
import { Checkbox } from "@vvedantb/native-ui/primitives";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

export type CodebaseCheckItem = { key: string; codebase: string; label: string; checked: boolean };

/**
 * The web `CodebaseCheckList`: codebase rows with a checkbox each, grouped
 * under their `owner/name`, a whole 44 row per tap. Shared by "New apps
 * found" and "Visible Codebases" so both look the same.
 */
export function CodebaseCheckList({
  items,
  onCheckedChange,
}: {
  items: ReadonlyArray<CodebaseCheckItem>;
  onCheckedChange: (item: CodebaseCheckItem, checked: boolean) => void;
}) {
  const foreground = EVA_THEME[useScheme()].foreground;
  const groups = new Map<string, CodebaseCheckItem[]>();
  for (const item of items) groups.set(item.codebase, [...(groups.get(item.codebase) ?? []), item]);
  return (
    <View className="gap-4">
      {[...groups].map(([codebase, group]) => (
        <View key={codebase} className="gap-1">
          <SectionLabel>{codebase}</SectionLabel>
          {group.map((item) => (
            <Pressable
              key={item.key}
              accessibilityRole="checkbox"
              accessibilityLabel={item.label}
              accessibilityState={{ checked: item.checked }}
              onPress={() => onCheckedChange(item, !item.checked)}
              className="min-h-11 flex-row items-center gap-3 px-1 active:opacity-70"
            >
              <Checkbox checked={item.checked} onCheckedChange={(checked) => onCheckedChange(item, checked)} accessibilityLabel={item.label} />
              <Text numberOfLines={1} className="min-w-0 flex-1 font-instrument-sans text-sm" style={{ color: foreground }}>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}
