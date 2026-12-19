import { userDisplayName, userInitials } from "@eva/shared";
import { avatarTone, avatarToneStyle, NEUTRAL_AVATAR_TONE } from "@eva/shared/avatarTone";
import { Text, View } from "react-native";
import Svg, { Circle, Ellipse } from "react-native-svg";

const SIZES = {
  16: { box: "size-4", text: { fontSize: 7, lineHeight: 9 } },
  20: { box: "size-5", text: { fontSize: 8.5, lineHeight: 11 } },
  24: { box: "size-6", text: { fontSize: 10, lineHeight: 12 } },
};

/** Tinted, glossy initials disc; no user shows a neutral person glyph. */
export function InitialsAvatar({ user, size }: { user: Parameters<typeof userInitials>[0] | undefined; size: keyof typeof SIZES }) {
  const tone = user ? avatarTone(userDisplayName(user) || (user.email ?? "")) : NEUTRAL_AVATAR_TONE;
  const { backgroundImage, boxShadow, color } = avatarToneStyle(tone);
  const { box, text } = SIZES[size];
  return (
    <View
      className={`${box} shrink-0 items-center justify-center overflow-hidden rounded-full`}
      style={{ experimental_backgroundImage: backgroundImage, boxShadow }}
      aria-hidden
    >
      {user ? (
        <Text style={{ ...text, fontWeight: "500", letterSpacing: -0.2, color }}>{userInitials(user)}</Text>
      ) : (
        <Svg viewBox="0 0 24 24" width={size} height={size} fill={color}>
          <Circle cx={12} cy={9} r={4.25} />
          <Ellipse cx={12} cy={24} rx={8} ry={6.5} />
        </Svg>
      )}
    </View>
  );
}
