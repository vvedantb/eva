import { APP_TAB_ICON_LABELS, APP_TAB_ICON_NAMES, appTabIconName, type AppTabIconName } from "@eva/shared/appTabIcons";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconActivity,
  IconBolt,
  IconBook,
  IconBug,
  IconChartBar,
  IconCloud,
  IconCode,
  IconComponents,
  IconCreditCard,
  IconDatabase,
  IconFlask,
  IconLayoutGrid,
  IconLock,
  IconMail,
  IconPalette,
  IconPhoto,
  IconServer,
  IconSettings,
  IconShoppingCart,
  IconTable,
  IconTerminal2,
  IconUsers,
  IconWebhook,
  IconWorld,
  type Icon,
} from "@vvedantb/native-ui/icons";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@vvedantb/native-ui/primitives";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useScheme } from "@/ui/theme";

const APP_TAB_ICONS: Record<AppTabIconName, Icon> = {
  IconLayoutGrid,
  IconDatabase,
  IconTable,
  IconComponents,
  IconWorld,
  IconTerminal2,
  IconCode,
  IconServer,
  IconCloud,
  IconChartBar,
  IconActivity,
  IconBook,
  IconMail,
  IconBug,
  IconFlask,
  IconPalette,
  IconPhoto,
  IconUsers,
  IconLock,
  IconCreditCard,
  IconShoppingCart,
  IconSettings,
  IconWebhook,
  IconBolt,
};

export function AppTabIconPicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (icon: AppTabIconName) => void;
  disabled?: boolean;
}) {
  const theme = EVA_THEME[useScheme()];
  const [open, setOpen] = useState(false);
  const selected = appTabIconName(value);
  const Selected = APP_TAB_ICONS[selected];
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Icon: ${APP_TAB_ICON_LABELS[selected]}`}
        disabled={disabled}
        onPress={() => setOpen(true)}
        className="size-11 items-center justify-center rounded-full bg-secondary active:opacity-70"
      >
        <Selected size={20} color={theme.foreground} />
      </Pressable>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Icon</SheetTitle>
          </SheetHeader>
          <SheetBody>
            <View className="flex-row flex-wrap">
              {APP_TAB_ICON_NAMES.map((name) => {
                const Choice = APP_TAB_ICONS[name];
                const isSelected = name === selected;
                return (
                  <View key={name} className="w-1/6 items-center py-1">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={APP_TAB_ICON_LABELS[name]}
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => {
                        setOpen(false);
                        if (!isSelected) onChange(name);
                      }}
                      className={`size-12 items-center justify-center rounded-full active:opacity-70 ${isSelected ? "bg-secondary" : ""}`}
                    >
                      <Choice size={24} active={isSelected} color={isSelected ? theme.primary : theme.foreground} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}
