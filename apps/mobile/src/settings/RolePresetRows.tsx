import { api, PERSONALISATION_PRESETS } from "@eva/backend";
import { IconBriefcase, IconBrush, IconCode } from "@tabler/icons-react-native";
import { SheetRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";

export type RolePresetKey = keyof typeof PERSONALISATION_PRESETS;

const PRESET_KEYS: RolePresetKey[] = ["business", "dev", "designer"];

const PRESET_ICONS: Record<RolePresetKey, typeof IconBriefcase> = { business: IconBriefcase, dev: IconCode, designer: IconBrush };

/**
 * The web `RolePresetPicker` as rows: each role preset with its label and
 * description; a tap picks it, another tap clears it (`auth.setRole`). Used by
 * Settings → Personalisation and the welcome setup's "Your role" step.
 */
export function RolePresetRows({ role }: { role: RolePresetKey | null }) {
  const setRole = useMutation(api.auth.setRole).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.auth.getPersonalisation, {});
    if (current) store.setQuery(api.auth.getPersonalisation, {}, { ...current, role: args.role });
  });
  return PRESET_KEYS.map((key) => (
    <SheetRow
      key={key}
      icon={PRESET_ICONS[key]}
      title={PERSONALISATION_PRESETS[key].label}
      detail={PERSONALISATION_PRESETS[key].description}
      active={role === key}
      onPress={() => {
        const next: RolePresetKey | null = role === key ? null : key;
        setRole({ role: next }).catch(() => toast.error("Couldn't update role preset", { id: "personalisation-role" }));
      }}
    />
  ));
}
