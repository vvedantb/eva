import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react-native";
import { Pressable } from "react-native";
import { useScheme } from "@/ui/theme";

export function StepButton({
  direction,
  label,
  disabled,
  onPress,
}: {
  direction: "previous" | "next";
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const scheme = useScheme();
  const Icon = direction === "previous" ? IconChevronLeft : IconChevronRight;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="size-11 items-center justify-center rounded-full"
      style={{ opacity: disabled ? 0.4 : 1 }}
    >
      <Icon size={20} color={EVA_THEME[scheme].foreground} />
    </Pressable>
  );
}
