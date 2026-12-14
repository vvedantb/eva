import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  EXPERIMENTAL_FLAGS_INTRO,
  searchExperimentalFlags,
  useExperimentalFlagSettings,
  type ExperimentalFlagKey,
} from "@eva/shared/experimentalFlags";
import { simpleViewState } from "@eva/shared/simpleView";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsSection, SettingsToggleRow } from "@vvedantb/native-ui/layout";
import { CenteredSpinner } from "@vvedantb/native-ui/primitives";
import { SearchInput } from "@vvedantb/native-ui/search-input";
import { toast } from "@vvedantb/native-ui/toast";
import { useState } from "react";
import { Text, View } from "react-native";
import { SettingsSwitch } from "@/settings/SettingsSwitch";
import { useScheme } from "@/ui/theme";

/**
 * Settings → Experimental, as the web page: its intro, a search over the
 * flags, and each group's flags as switches (`EXPERIMENTAL_FLAG_GROUPS`, the
 * one list both apps read). Simple view is a master switch over its parts,
 * which sit indented under it, title only. A flag is per account, so it
 * follows you between the web and the phone.
 */
export default function ExperimentalSettingsScreen() {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  const [search, setSearch] = useState("");
  const { flags, setFlag, setSimpleView } = useExperimentalFlagSettings();
  const toggle = (key: ExperimentalFlagKey, enabled: boolean) => {
    setFlag({ key, enabled }).catch(() => toast.error("Couldn't update setting", { id: `experimental-${key}` }));
  };
  const toggleSimpleView = (enabled: boolean) => {
    setSimpleView({ enabled }).catch(() => toast.error("Couldn't update setting", { id: "experimental-simpleView" }));
  };
  const groups = searchExperimentalFlags(search);

  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Experimental" fallbackHref="/settings" />
      {flags === undefined ? (
        <CenteredSpinner label="Loading experimental features" />
      ) : (
        <ScreenContainer>
          <View className="gap-6">
            <Text className="font-instrument-sans text-sm" style={{ color: muted }}>
              {EXPERIMENTAL_FLAGS_INTRO}
            </Text>
            <SearchInput
              size="md"
              value={search}
              onChange={setSearch}
              label="Search experimental features"
              placeholder="Search experimental features"
            />
            {groups.length === 0 ? (
              <Text className="font-instrument-sans py-8 text-center text-sm" style={{ color: muted }}>
                {`No features match "${search.trim()}".`}
              </Text>
            ) : (
              groups.map((group) => (
                <SettingsSection key={group.title} title={group.title} bodyVariant="list">
                  {group.flags.map((flag) =>
                    "key" in flag ? (
                      <SettingsToggleRow
                        key={flag.key}
                        title={flag.title}
                        description={flag.description}
                        checked={flags[flag.key]}
                        onCheckedChange={(checked) => toggle(flag.key, checked)}
                        action={<SettingsSwitch checked={flags[flag.key]} onCheckedChange={(checked) => toggle(flag.key, checked)} />}
                      />
                    ) : (
                      <View key={flag.master}>
                        <SettingsToggleRow
                          title={flag.title}
                          description={flag.description}
                          checked={simpleViewState(flags) === "on"}
                          onCheckedChange={toggleSimpleView}
                          action={
                            <View className="flex-row items-center gap-2">
                              {simpleViewState(flags) === "mixed" ? (
                                <Text className="font-instrument-sans text-xs" style={{ color: muted }}>
                                  Mixed
                                </Text>
                              ) : null}
                              <SettingsSwitch
                                checked={simpleViewState(flags) === "on"}
                                onCheckedChange={toggleSimpleView}
                                label={flag.title}
                              />
                            </View>
                          }
                        />
                        {flag.parts.map((part) => (
                          <View key={part.key} style={{ paddingLeft: 24 }}>
                            <SettingsToggleRow
                              title={part.title}
                              checked={flags[part.key]}
                              onCheckedChange={(checked) => toggle(part.key, checked)}
                              action={
                                <SettingsSwitch
                                  checked={flags[part.key]}
                                  onCheckedChange={(checked) => toggle(part.key, checked)}
                                  label={part.title}
                                />
                              }
                            />
                          </View>
                        ))}
                      </View>
                    ),
                  )}
                </SettingsSection>
              ))
            )}
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}
