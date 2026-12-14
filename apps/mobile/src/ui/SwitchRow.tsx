import { EVA_THEME } from "@eva/shared/evaTheme";
import { SettingsToggleRow } from "@vvedantb/native-ui/layout";
import { Switch } from "@vvedantb/native-ui/primitives";
import { tokens } from "@vvedantb/native-ui/theme";
import { useScheme } from "@/ui/theme";

/** A settings row with Eva's switch (muted off track, white thumb off, primary-foreground thumb on); the whole row toggles it. */
export function SwitchRow({
  title,
  description,
  checked,
  disabled,
  onCheckedChange,
}: {
  title: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const theme = EVA_THEME[useScheme()];
  return (
    <SettingsToggleRow
      title={title}
      description={description}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onCheckedChange}
      accessibilityLabel={title}
      action={
        <Switch
          size="md"
          checked={checked}
          disabled={disabled}
          onCheckedChange={onCheckedChange}
          offColor={theme.muted}
          thumbStyle={{ backgroundColor: checked ? theme.primaryForeground : tokens.color.white }}
        />
      }
    />
  );
}
