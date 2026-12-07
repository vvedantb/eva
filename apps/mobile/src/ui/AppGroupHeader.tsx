import type { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChevronDown, IconPlus } from "@tabler/icons-react-native";
import type { FunctionReturnType } from "convex/server";
import { Pressable, Text, View } from "react-native";
import { RepoLogo } from "@/ui/RepoLogo";
import { useScheme } from "@/ui/theme";

type RepoRow = FunctionReturnType<typeof api.githubRepos.list>[number];

const TEXT_2XS = { fontSize: 11, lineHeight: 16, letterSpacing: 0.11 };

/**
 * One app group's header in a cross-app list (Sessions, Projects), at phone
 * width: a button that folds the group (logo or initial, name, live count,
 * chevron), then the web "+" on an app when `onNew` is set: the web
 * `RepoSectionGroup` header.
 */
export function AppGroupHeader({
  repo,
  label,
  open,
  live = 0,
  onToggle,
  newLabel,
  onNew,
}: {
  repo: RepoRow;
  label: string;
  open: boolean;
  live?: number;
  onToggle: () => void;
  newLabel?: string;
  onNew?: () => void;
}) {
  const scheme = useScheme();
  const muted = EVA_THEME[scheme].mutedForeground;
  return (
    <View className="flex-row items-center pr-2">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        className="min-h-11 flex-1 flex-row items-center gap-2 pl-4 active:opacity-70"
      >
        <RepoLogo
          logoUrl={repo.logoUrl}
          size={18}
          fallback={
            <View
              className="h-[18px] w-[18px] items-center justify-center rounded-full"
              style={{ backgroundColor: EVA_THEME[scheme].muted }}
            >
              <Text
                className="font-instrument-sans-semibold"
                style={{ fontSize: 10, lineHeight: 14, letterSpacing: 0.1, color: muted, fontWeight: "600" }}
              >
                {label.charAt(0).toUpperCase()}
              </Text>
            </View>
          }
        />
        <View className="min-w-0 shrink flex-row items-center gap-1.5">
          <Text
            numberOfLines={1}
            className="font-instrument-sans-medium min-w-0 shrink text-sm"
            style={{ color: muted, fontWeight: "500" }}
          >
            {label}
          </Text>
          {live > 0 ? (
            <View className="flex-row items-center gap-1 px-1.5" accessibilityLabel={`${live} running`}>
              <View className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: EVA_THEME[scheme].success }} />
              <Text
                className="font-instrument-sans-medium"
                style={{ ...TEXT_2XS, color: muted, fontWeight: "500", fontVariant: ["tabular-nums"] }}
              >
                {live}
              </Text>
            </View>
          ) : null}
          <View style={open ? undefined : { transform: [{ rotate: "-90deg" }] }}>
            <IconChevronDown size={14} color={muted} />
          </View>
        </View>
      </Pressable>
      {onNew ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={newLabel ?? `New in ${label}`}
          onPress={onNew}
          hitSlop={2}
          className="h-10 w-10 items-center justify-center rounded-lg active:opacity-70"
        >
          <IconPlus size={14} color={muted} />
        </Pressable>
      ) : null}
    </View>
  );
}
