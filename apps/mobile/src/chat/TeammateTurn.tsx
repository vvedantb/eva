import { BUBBLE_CHAT_NAME } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { MessageContent } from "@vvedantb/native-ui/ai";
import type { ReactNode } from "react";
import { Text, View, type ViewStyle } from "react-native";
import { EvaMark } from "@/ui/EvaMark";
import { InitialsAvatar } from "@/ui/InitialsAvatar";
import { useScheme } from "@/ui/theme";

/** A teammate's turn sits on the left, its parts at the start, as the web `ml-0 mr-auto` and `items-start`. */
export const TEAMMATE_SIDE: ViewStyle = { alignSelf: "flex-start", alignItems: "flex-start" };

/** The web `pl-6` that lines a teammate's footer up with the bubble (avatar 16 and gap 8). */
export const TEAMMATE_FOOTER_INSET = "pl-6";

/**
 * The teammate's first name above their bubble: `text-2xs font-medium`, muted,
 * 36 in (`pl-9`), as the web.
 */
export function TeammateName({ name }: { name: string }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Text
      numberOfLines={1}
      className="font-instrument-sans-medium pl-9"
      style={{ fontSize: 11, lineHeight: 16, letterSpacing: 0.11, fontWeight: "500", color: theme.mutedForeground }}
    >
      {name}
    </Text>
  );
}

/**
 * A teammate's bubble, as the web `UserTurnBubble` with `isOtherUser`: their
 * 16 avatar at the bottom left, 8 from a `bg-secondary` bubble whose
 * bottom-left corner is square against it.
 */
export function TeammateBubble({
  sender,
  joinsNext,
  children,
}: {
  sender: { firstName?: string; lastName?: string; fullName?: string } | undefined;
  joinsNext: boolean;
  children: ReactNode;
}) {
  return (
    <SideBubble avatar={<InitialsAvatar user={sender} size={16} />} joinsNext={joinsNext}>
      {children}
    </SideBubble>
  );
}

/** The Eva mark and "Eva" above a coordinator reply, as the web `EvaSenderRow`. */
export function EvaSenderRow() {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="flex-row items-center gap-2 px-1">
      <EvaMark size={16} />
      <Text
        numberOfLines={1}
        className="font-instrument-sans-medium"
        style={{ fontSize: 11, lineHeight: 16, letterSpacing: 0.11, fontWeight: "500", color: theme.mutedForeground }}
      >
        {BUBBLE_CHAT_NAME.coordinator}
      </Text>
    </View>
  );
}

/**
 * Eva's reply in the project coordinator chat, as the web `assistantBubble`:
 * plain text at full width, with no bubble, so people's bubbles and Eva's
 * answers read apart. Its `EvaSenderRow` sits above.
 */
export function EvaReply({ children }: { children: ReactNode }) {
  return <View className="min-w-0 max-w-full px-1">{children}</View>;
}

/**
 * Ave's reply in Manager Ave's chat, as the web `bubbleChat="ave"`: its own
 * filled bubble on the left, sized to the text, with no reasoning trace.
 */
export function AveReply({ children }: { children: ReactNode }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <MessageContent bubble="tint" className="shrink self-start px-3 py-2" style={{ backgroundColor: theme.secondary }}>
      {children}
    </MessageContent>
  );
}

function SideBubble({
  avatar,
  joinsNext,
  className,
  children,
}: {
  avatar: ReactNode;
  joinsNext: boolean;
  className?: string;
  children: ReactNode;
}) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className={`min-w-0 max-w-full flex-row items-end gap-2 ${className ?? ""}`}>
      <View className="size-4">{joinsNext ? null : avatar}</View>
      <MessageContent
        bubble="tint"
        className="shrink px-4 py-3"
        style={joinsNext ? { backgroundColor: theme.secondary } : { backgroundColor: theme.secondary, borderBottomLeftRadius: 0 }}
      >
        {children}
      </MessageContent>
    </View>
  );
}
