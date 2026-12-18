import { EVA_THEME } from "@eva/shared/evaTheme";
import { Switch } from "@vvedantb/native-ui/primitives";
import { tokens } from "@vvedantb/native-ui/theme";
import { useScheme } from "@/ui/theme";

export function SettingsSwitch({
  checked,
  disabled,
  onCheckedChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
}) {
  const scheme = useScheme();
  return (
    <Switch
      size="md"
      checked={checked}
      disabled={disabled}
      onCheckedChange={onCheckedChange}
      accessibilityLabel={label}
      offColor={EVA_THEME[scheme].muted}
      thumbStyle={{ backgroundColor: checked ? EVA_THEME[scheme].primaryForeground : tokens.color.white }}
    />
  );
}
