import { BUBBLE_CHAT_NAME, type SystemMessageBubble } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { MessageContent } from "@vvedantb/native-ui/ai";
import type { ReactNode } from "react";
import { Text, View, type ViewStyle } from "react-native";
import { IconEva } from "@vvedantb/native-ui/brand";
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
      style={{ fontSize: 11, lineHeight: 16, fontWeight: "500", color: theme.mutedForeground }}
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
      <IconEva title="Eva" size={16} />
      <Text
        numberOfLines={1}
        className="font-instrument-sans-medium"
        style={{ fontSize: 11, lineHeight: 16, fontWeight: "500", color: theme.mutedForeground }}
      >
        {BUBBLE_CHAT_NAME.coordinator}
      </Text>
    </View>
  );
}

/**
 * Ave's reply in Manager Ave's chat, as the web `bubbleChat="ave"`: its own
 * filled bubble with no reasoning trace. It takes the full row width: a bubble
 * that shrinks to its text (`self-start`) measures 0 wide around the markdown's
 * `flex: 1` blocks, so the text wrapped one character per line.
 */
export function AveReply({ children }: { children: ReactNode }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <MessageContent bubble="tint" className="px-3 py-2" style={{ backgroundColor: theme.secondary }}>
      {children}
    </MessageContent>
  );
}

/** Eva's reply in the project coordinator chat: the same tinted bubble as `AveReply`, under its `EvaSenderRow`. */
export function EvaReply({ children }: { children: ReactNode }) {
  return <AveReply>{children}</AveReply>;
}

/**
 * One read-only message in a chat bubble, as the web `MessageBubble`: `"eva"`
 * on the left in `EvaReply`, `"sent"` on the right in your own tinted bubble.
 * Eva's bubble takes a fixed width, as `AveReply` explains.
 */
export function MessageBubble({ bubble, children }: { bubble: SystemMessageBubble; children: ReactNode }) {
  return bubble === "eva" ? (
    <View className="self-start" style={{ width: "95%" }}>
      <EvaReply>{children}</EvaReply>
    </View>
  ) : (
    <View className="self-end" style={{ maxWidth: "95%" }}>
      <MessageContent bubble="tint">{children}</MessageContent>
    </View>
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
