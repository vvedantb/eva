import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconSearch } from "@tabler/icons-react-native";
import { HeaderIconButton } from "@vvedantb/native-ui/primitives";
import { SearchInput } from "@vvedantb/native-ui/search-input";
import { View } from "react-native";
import { useScheme } from "@/ui/theme";

export function HeaderSearchButton({ label, onPress }: { label: string; onPress: () => void }) {
  const foreground = EVA_THEME[useScheme()].foreground;
  return (
    <HeaderIconButton label={label} onPress={onPress}>
      <IconSearch size={18} color={foreground} />
    </HeaderIconButton>
  );
}

export function HeaderSearchField({
  value,
  onChange,
  searching,
  onSearchingChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  searching: boolean;
  onSearchingChange: (searching: boolean) => void;
  label: string;
}) {
  if (!searching && value === "") return null;
  return (
    <View className="px-4 pb-2">
      <SearchInput
        size="md"
        autoFocus
        value={value}
        onChange={onChange}
        onClear={() => onSearchingChange(false)}
        onBlur={() => {
          if (value === "") onSearchingChange(false);
        }}
        label={label}
        placeholder={`${label}...`}
        returnKeyType="search"
      />
    </View>
  );
}
