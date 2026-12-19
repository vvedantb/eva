import { BUBBLE_CHAT_NAME, type ViewedMessageSender } from "@eva/shared";
import { EVA_TEAMMATE_NAME, isPlainTextReply } from "@eva/shared/evaReply";
import { CHAT_AVATAR_SIZE, CHAT_BUBBLE_PADDING_X, CHAT_NAME_INSET } from "@eva/shared/chatAvatar";
import { formatClockTime } from "@eva/shared/dayLabel";
import { IconChecklist } from "@tabler/icons-react-native";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { MessageContent } from "@vvedantb/native-ui/ai";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { tokens } from "@vvedantb/native-ui/theme";
import type { ReactNode } from "react";
import { Text, View, type ViewStyle } from "react-native";
import { IconEva } from "@vvedantb/native-ui/brand";
import { renderChatLink } from "@/chat/DocLinkText";
import { ModelIcon, type TurnModel } from "@/chat/MessageDetails";
import { InitialsAvatar } from "@/ui/InitialsAvatar";
import { useScheme } from "@/ui/theme";

const BUBBLE_PADDING_STYLE = { paddingHorizontal: CHAT_BUBBLE_PADDING_X };
const AVATAR_SLOT_STYLE = { width: CHAT_AVATAR_SIZE, height: CHAT_AVATAR_SIZE };

/** A teammate's turn sits on the left, its parts at the start, as the web `ml-0 mr-auto` and `items-start`. */
export const TEAMMATE_SIDE: ViewStyle = { alignSelf: "flex-start", alignItems: "flex-start" };

/** The web `pl-8` that lines a teammate's footer up with the bubble (avatar 24 and gap 8). */
export const TEAMMATE_FOOTER_INSET = "pl-8";

/**
 * The teammate's first name above their bubble: `text-2xs font-medium`, muted,
 * left inset `CHAT_NAME_INSET` (it starts at the bubble text), then " · " and the clock time when `at` is set,
 * then " · " and the turn's provider icon when `model` is set, as the web. The icon's title holds the model and account.
 */
export function TeammateName({ name, at, model }: { name: string; at?: number; model?: TurnModel }) {
  const theme = EVA_THEME[useScheme()];
  const label = (
    <Text
      numberOfLines={1}
      className="font-instrument-sans-medium shrink"
      style={{ fontSize: 11, lineHeight: 16, fontWeight: "500", color: theme.mutedForeground }}
    >
      {name}
      {at !== undefined ? <SenderTime at={at} /> : null}
      {model ? <SenderTime separatorOnly /> : null}
    </Text>
  );
  return (
    <View className="flex-row items-center" style={{ paddingLeft: CHAT_NAME_INSET }}>
      {label}
      {model ? (
        <View style={{ opacity: 0.7 }}>
          <ModelIcon {...model} />
        </View>
      ) : null}
    </View>
  );
}

function SenderTime(props: { at: number } | { separatorOnly: true }) {
  return (
    <Text className="font-instrument-sans" style={{ fontWeight: "400", opacity: 0.7 }}>
      {"at" in props ? ` · ${formatClockTime(props.at)}` : " · "}
    </Text>
  );
}

/**
 * A teammate's bubble, as the web `UserTurnBubble` with `isOtherUser`: their
 * 24 avatar at the bottom left, 8 from a `bg-secondary` bubble whose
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
    <SideBubble avatar={<InitialsAvatar user={sender} size={CHAT_AVATAR_SIZE} />} joinsNext={joinsNext}>
      {children}
    </SideBubble>
  );
}

export function EvaTeammateBubble({ joinsNext, fill, children }: { joinsNext: boolean; fill: boolean; children: ReactNode }) {
  return (
    <SideBubble avatar={<IconEva title="Eva" size={CHAT_AVATAR_SIZE} />} joinsNext={joinsNext} className={fill ? "w-full" : undefined}>
      {children}
    </SideBubble>
  );
}

/** An icon and a sender name above a bubble, then " · " and the time when `at` is set, as the web `SenderRow`. */
export function SenderRow({ icon, name, at }: { icon: ReactNode; name: string; at?: number }) {
  const theme = EVA_THEME[useScheme()];
  const textStyle = { fontSize: 11, lineHeight: 16, color: theme.mutedForeground };
  return (
    <View className="flex-row items-center gap-2 px-1">
      {icon}
      <Text numberOfLines={1} className="font-instrument-sans-medium shrink" style={{ ...textStyle, fontWeight: "500" }}>
        {name}
        {at !== undefined ? <SenderTime at={at} /> : null}
      </Text>
    </View>
  );
}

export function EvaSenderRow({ at }: { at?: number }) {
  return <SenderRow icon={<IconEva title="Eva" size={16} />} name={BUBBLE_CHAT_NAME.coordinator} at={at} />;
}

export function AveReply({ children }: { children: ReactNode }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <MessageContent
      bubble="tint"
      className="py-2"
      style={{ ...BUBBLE_PADDING_STYLE, backgroundColor: theme.surfaceSecondary, borderRadius: tokens.radius.lg }}
    >
      {children}
    </MessageContent>
  );
}

/**
 * Whether markdown has a list item, a table or a code fence. The phone draws
 * list items and table cells with `flex: 1`, which measures 0 wide inside a
 * bubble that fits its text, so a reply with one needs the full row width.
 */
export function markdownFillsRow(content: string): boolean {
  return /^\s*(?:[-*+]|\d+[.)])\s|^\s*\||\|\s*:?-{3}|^\s*(?:```|~~~)/m.test(content);
}

/**
 * Eva's reply in the project coordinator chat (a reply that is not plain text),
 * under a `TeammateName`: the same tinted bubble as `AveReply`, with the Eva
 * mark at the bottom left unless `joinsNext`, as the web `EvaReplyFrame`. As the
 * web (`w-fit max-w-full`), it fits its text with `fit`. Without it, the bubble
 * takes the rest of the row (see `markdownFillsRow`).
 */
export function EvaReply({ fit, joinsNext = false, children }: { fit: boolean; joinsNext?: boolean; children: ReactNode }) {
  return (
    <View className="min-w-0 max-w-full flex-row items-end gap-2">
      <View style={AVATAR_SLOT_STYLE}>{joinsNext ? null : <IconEva title="Eva" size={CHAT_AVATAR_SIZE} />}</View>
      <View className={fit ? "min-w-0 shrink" : "min-w-0 flex-1"}>
        <AveReply>{children}</AveReply>
      </View>
    </View>
  );
}

export function ViewedMessage({ sender, at, content }: { sender: ViewedMessageSender; at?: number; content: string }) {
  const theme = EVA_THEME[useScheme()];
  const prose = <Markdown renderLink={renderChatLink}>{content}</Markdown>;
  if (sender.kind === "eva" && isPlainTextReply({ content })) {
    return (
      <View className="gap-0.5 self-start" style={{ width: "95%" }}>
        <TeammateName name={EVA_TEAMMATE_NAME} at={at} />
        <EvaTeammateBubble joinsNext={false} fill>
          {prose}
        </EvaTeammateBubble>
      </View>
    );
  }
  return (
    <View className="gap-1 self-start" style={{ width: "95%" }}>
      {sender.kind === "eva" ? <EvaSenderRow at={at} /> : null}
      {sender.kind === "task" ? (
        <SenderRow icon={<IconChecklist size={16} color={theme.mutedForeground} />} name={sender.label} at={at} />
      ) : null}
      {sender.kind === "eva" || sender.kind === "ave" ? (
        <AveReply>{prose}</AveReply>
      ) : (
        <MessageContent
          bubble="tint"
          className="py-2"
          style={{ ...BUBBLE_PADDING_STYLE, backgroundColor: theme.secondary, borderRadius: tokens.radius.lg }}
        >
          {prose}
        </MessageContent>
      )}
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
      <View style={AVATAR_SLOT_STYLE}>{joinsNext ? null : avatar}</View>
      <MessageContent
        bubble="tint"
        className="shrink py-3"
        style={{ ...BUBBLE_PADDING_STYLE, backgroundColor: theme.secondary, ...(joinsNext ? {} : { borderBottomLeftRadius: 0 }) }}
      >
        {children}
      </MessageContent>
    </View>
  );
}
