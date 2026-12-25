import { EVA_THEME } from "@eva/shared/evaTheme";
import type { IconProps } from "@tabler/icons-react-native";
import { chatTextSize } from "@vvedantb/native-ui/ai";
import { useReduceTransparency } from "@vvedantb/native-ui/floating";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { BlurView, type BlurViewProps } from "expo-blur";
import type { ComponentType } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

export type ChipBlurTarget = BlurViewProps["blurTarget"];

const CHIP_HEIGHT = 32;
const TOUCH_HEIGHT = 48;

/** The web `glassLensClass` recipe, which native-ui does not export. */
const LENS = {
  light: {
    fill: "rgba(255, 255, 255, 0.55)",
    shadow:
      "inset 0px 0px 0px 0.75px rgba(255, 255, 255, 0.9), inset 0px 0px 0px 1.75px rgba(0, 0, 0, 0.06), inset 1.5px 1.5px 1px -1px rgb(255, 255, 255), inset -1.5px -1.5px 1px -1px rgba(255, 255, 255, 0.6), inset 0px 12px 12px -10px rgba(255, 255, 255, 0.8), 0px 3px 8px rgba(0, 0, 0, 0.12), 0px 1px 2px rgba(0, 0, 0, 0.14)",
  },
  dark: {
    fill: "rgba(255, 255, 255, 0.16)",
    shadow:
      "inset 0px 0px 0px 0.75px rgba(255, 255, 255, 0.1), inset 1.5px 1.5px 1px -1px rgba(255, 255, 255, 0.45), inset -1.5px -1.5px 1px -1px rgba(255, 255, 255, 0.15), inset 0px 12px 12px -10px rgba(255, 255, 255, 0.18), 0px 3px 8px rgba(0, 0, 0, 0.35)",
  },
} as const;

/** Android can blur only a `BlurTargetView`, and only from Android 12 at full scroll speed. */
function canBlur(blurTarget: ChipBlurTarget): boolean {
  if (Platform.OS !== "android") return true;
  return blurTarget !== undefined && Platform.Version >= 31;
}

/** The pill above the message box, the phone's `ComposerChip`. */
export function GlassChip({
  icon: Icon,
  iconTone = "muted",
  label,
  accessibilityLabel = label,
  onPress,
  blurTarget,
  testID,
}: {
  icon: ComponentType<IconProps>;
  iconTone?: "muted" | "primary";
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  blurTarget?: ChipBlurTarget;
  testID?: string;
}) {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const lens = LENS[scheme === "light" ? "light" : "dark"];
  const largerText = useLargerText();
  const reduceTransparency = useReduceTransparency();
  const blurs = canBlur(blurTarget) && !reduceTransparency;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={{ top: (TOUCH_HEIGHT - CHIP_HEIGHT) / 2, bottom: (TOUCH_HEIGHT - CHIP_HEIGHT) / 2 }}
      onPress={onPress}
      className={`flex-row items-center gap-1.5 rounded-full active:opacity-70 ${largerText ? "min-h-12 px-4" : "min-h-8 px-3"}`}
    >
      <View
        pointerEvents="none"
        className="overflow-hidden rounded-full"
        style={[StyleSheet.absoluteFill, blurs ? null : { backgroundColor: theme.background }]}
      >
        {blurs ? (
          <BlurView
            tint={scheme === "light" ? "light" : "dark"}
            intensity={50}
            blurMethod="dimezisBlurViewSdk31Plus"
            blurTarget={blurTarget}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: lens.fill }]} />
      </View>
      <View pointerEvents="none" className="rounded-full" style={[StyleSheet.absoluteFill, { boxShadow: lens.shadow }]} />
      <View>
        <Icon size={largerText ? 18 : 14} color={iconTone === "primary" ? theme.primary : theme.mutedForeground} />
      </View>
      <Text className={`font-instrument-sans ${chatTextSize("small", largerText)}`} style={{ color: theme.foreground }}>
        {label}
      </Text>
    </Pressable>
  );
}
