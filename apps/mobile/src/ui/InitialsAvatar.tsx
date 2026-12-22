import { userDisplayName, userInitials } from "@eva/shared";
import { AVATAR_TEXT_EMBOSS, avatarTone, avatarToneStyle, NEUTRAL_AVATAR_TONE } from "@eva/shared/avatarTone";
import { Text, View } from "react-native";

const SIZES = {
  16: { box: "size-4", oneLetter: true, text: { fontSize: 8, lineHeight: 10 } },
  20: { box: "size-5", oneLetter: true, text: { fontSize: 9, lineHeight: 12 } },
  24: { box: "size-6", oneLetter: false, text: { fontSize: 10, lineHeight: 12 } },
};

const TEXT_EMBOSS = {
  textShadowColor: AVATAR_TEXT_EMBOSS.color,
  textShadowOffset: { width: 0, height: AVATAR_TEXT_EMBOSS.offsetY },
  textShadowRadius: 0,
};

/** Tinted, glossy initials disc; no user shows a neutral "?". */
export function InitialsAvatar({ user, size }: { user: Parameters<typeof userInitials>[0] | undefined; size: keyof typeof SIZES }) {
  const tone = user ? avatarTone(userDisplayName(user) || (user.email ?? "")) : NEUTRAL_AVATAR_TONE;
  const { backgroundImage, boxShadow, color } = avatarToneStyle(tone);
  const { box, oneLetter, text } = SIZES[size];
  const initials = user ? userInitials(user) : "?";
  return (
    <View
      className={`${box} shrink-0 items-center justify-center overflow-hidden rounded-full`}
      style={{ experimental_backgroundImage: backgroundImage, boxShadow }}
      aria-hidden
    >
      <Text style={{ ...text, ...TEXT_EMBOSS, fontWeight: "500", color }}>{oneLetter ? Array.from(initials)[0] : initials}</Text>
    </View>
  );
}
