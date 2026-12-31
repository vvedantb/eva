import { CHAT_AVATAR_SIZE } from "@eva/shared/chatAvatar";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  BOT_TYPER_ID,
  typingAnnouncement,
  typingBubbleAvatars,
  type TypingUser,
} from "@eva/shared/typingPresence";
import { Text, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { IconEva } from "@vvedantb/native-ui/brand";
import { UserAvatar } from "@vvedantb/native-ui/primitives";
import { useScheme } from "@/ui/theme";

const DOT_FADE = { duration: 420 };
const AVATAR = CHAT_AVATAR_SIZE + 4;

function TypingDot({ index, color }: { index: number; color: string }) {
  const opacity = useSharedValue(0.35);
  const reduceMotion = useReducedMotion();
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const start = () =>
    !reduceMotion &&
    opacity.set(withDelay(index * 200, withRepeat(withSequence(withTiming(1, DOT_FADE), withTiming(0.35, DOT_FADE)), -1)));
  return <Animated.View onLayout={start} style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }, style]} />;
}

/** Eva's three-dot bubble in a preview comment thread or card; screen readers hear `label`. */
export function WorkingBubble({ label, background }: { label: string; background?: string }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      className="flex-row items-center gap-1 self-start rounded-full px-3 py-2.5"
      style={{ backgroundColor: background ?? theme.secondary }}
    >
      {[0, 1, 2].map((index) => (
        <TypingDot key={index} index={index} color={theme.mutedForeground} />
      ))}
    </View>
  );
}

function TypingAvatar({ typer, index }: { typer: TypingUser; index: number }) {
  const theme = EVA_THEME[useScheme()];
  const isBot = typer.userId === BOT_TYPER_ID;
  return (
    <View
      className="items-center justify-center rounded-full"
      style={{
        width: AVATAR,
        height: AVATAR,
        marginLeft: index > 0 ? -8 : 0,
        borderWidth: 2,
        borderColor: theme.background,
        backgroundColor: isBot ? theme.secondary : undefined,
      }}
    >
      {isBot ? <IconEva title="Eva" size={Math.round(CHAT_AVATAR_SIZE * 0.6)} /> : <UserAvatar user={{ firstName: typer.firstName, accentColor: typer.accentColor }} size={CHAT_AVATAR_SIZE} />}
    </View>
  );
}

/** `status`: what Eva does now, beside the dots. */
export function TypingBubble({ typers, status }: { typers: readonly TypingUser[]; status?: string }) {
  const theme = EVA_THEME[useScheme()];
  if (typers.length === 0) return null;
  const { shown, more } = typingBubbleAvatars(typers);
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityLabel={typingAnnouncement(typers)}
      className="flex-row items-end gap-2 self-start px-1 pb-1.5"
    >
      {shown.length > 0 ? (
        <View className="flex-row pb-1">
          {shown.map((typer, index) => (
            <TypingAvatar key={typer.userId} typer={typer} index={index} />
          ))}
          {more > 0 ? (
            <View
              className="items-center justify-center rounded-full"
              style={{ width: AVATAR, height: AVATAR, marginLeft: -8, borderWidth: 2, borderColor: theme.background, backgroundColor: theme.secondary }}
            >
              <Text className="font-instrument-sans-medium" style={{ fontSize: 9, fontWeight: "500", color: theme.mutedForeground }}>
                {`+${more}`}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
      <View className="mb-2 ml-2">
        <View className="flex-row items-center gap-1 rounded-full px-3.5 py-3" style={{ backgroundColor: theme.secondary }}>
          {[0, 1, 2].map((index) => (
            <TypingDot key={index} index={index} color={theme.mutedForeground} />
          ))}
        </View>
        <View className="absolute rounded-full" style={{ left: -4, bottom: -4, width: 12, height: 12, backgroundColor: theme.secondary }} />
        <View className="absolute rounded-full" style={{ left: -10, bottom: -10, width: 6, height: 6, backgroundColor: theme.secondary }} />
      </View>
      {status ? (
        <Text numberOfLines={1} className="mb-2 shrink font-instrument-sans text-xs" style={{ lineHeight: 32, color: theme.mutedForeground }}>
          {status}
        </Text>
      ) : null}
    </View>
  );
}
