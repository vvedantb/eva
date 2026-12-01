import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { EXPERIMENTAL_FLAGS_INTRO, searchExperimentalFlags, type ExperimentalFlagKey } from "@eva/shared/experimentalFlags";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsSection, SettingsToggleRow } from "@vvedantb/native-ui/layout";
import { CenteredSpinner } from "@vvedantb/native-ui/primitives";
import { SearchInput } from "@vvedantb/native-ui/search-input";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Text, View } from "react-native";
import { SettingsSwitch } from "@/settings/SettingsSwitch";
import { useScheme } from "@/ui/theme";

/**
 * Settings → Experimental, as the web page: its intro, a search over the
 * flags, and each group's flags as switches (`EXPERIMENTAL_FLAG_GROUPS`, the
 * one list both apps read). A flag is per account, so it follows you between
 * the web and the phone.
 */
export default function ExperimentalSettingsScreen() {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  const [search, setSearch] = useState("");
  const flags = useQuery(api.auth.getExperimentalFlags, {});
  const setFlag = useMutation(api.auth.setExperimentalFlag).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.auth.getExperimentalFlags, {});
    if (current) store.setQuery(api.auth.getExperimentalFlags, {}, { ...current, [args.key]: args.enabled });
  });
  const toggle = (key: ExperimentalFlagKey, enabled: boolean) => {
    setFlag({ key, enabled }).catch(() => toast.error("Couldn't update setting", { id: `experimental-${key}` }));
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
                  {group.flags.map((flag) => (
                    <SettingsToggleRow
                      key={flag.key}
                      title={flag.title}
                      description={flag.description}
                      checked={flags[flag.key]}
                      onCheckedChange={(checked) => toggle(flag.key, checked)}
                      action={<SettingsSwitch checked={flags[flag.key]} onCheckedChange={(checked) => toggle(flag.key, checked)} />}
                    />
                  ))}
                </SettingsSection>
              ))
            )}
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}
