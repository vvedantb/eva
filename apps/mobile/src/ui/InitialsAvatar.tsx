import { userInitials } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

const SIZES = {
  16: { box: "size-4", text: { fontSize: 8, lineHeight: 10 } },
  20: { box: "size-5", text: { fontSize: 9, lineHeight: 12 } },
  24: { box: "size-6", text: { fontSize: 10, lineHeight: 12 } },
};

/**
 * A user's initials on a muted disc: the phone's `InitialsAvatar`, as the web
 * one (`InitialsAvatar` in `@eva/shared/user-initials`). Without a user (a profile still loading) the disc is empty,
 * so the row does not jump when the name arrives. Screen readers skip it: the
 * name beside it says who it is.
 */
export function InitialsAvatar({ user, size }: { user: Parameters<typeof userInitials>[0] | undefined; size: keyof typeof SIZES }) {
  const theme = EVA_THEME[useScheme()];
  const { box, text } = SIZES[size];
  return (
    <View
      className={`${box} shrink-0 items-center justify-center rounded-full`}
      style={{ backgroundColor: theme.muted }}
      aria-hidden
    >
      {user ? <Text style={{ ...text, fontWeight: "500", color: theme.mutedForeground }}>{userInitials(user)}</Text> : null}
    </View>
  );
}
