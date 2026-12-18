import { BUBBLE_CHAT_NAME, type ViewedMessageSender } from "@eva/shared";
import { EVA_TEAMMATE_NAME, isPlainTextReply } from "@eva/shared/evaReply";
import { CHAT_AVATAR_SIZE } from "@eva/shared/chatAvatar";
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
import { InitialsAvatar } from "@/ui/InitialsAvatar";
import { useScheme } from "@/ui/theme";

const AVATAR_SLOT_STYLE = { width: CHAT_AVATAR_SIZE, height: CHAT_AVATAR_SIZE };

/** A teammate's turn sits on the left, its parts at the start, as the web `ml-0 mr-auto` and `items-start`. */
export const TEAMMATE_SIDE: ViewStyle = { alignSelf: "flex-start", alignItems: "flex-start" };

/** The web `pl-7` that lines a teammate's footer up with the bubble (avatar 20 and gap 8). */
export const TEAMMATE_FOOTER_INSET = "pl-7";

/**
 * The teammate's first name above their bubble: `text-2xs font-medium`, muted,
 * 36 in (`pl-9`), then " · " and the clock time when `at` is set, as the web.
 */
export function TeammateName({ name, at }: { name: string; at?: number }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Text
      numberOfLines={1}
      className="font-instrument-sans-medium pl-9"
      style={{ fontSize: 11, lineHeight: 16, fontWeight: "500", color: theme.mutedForeground }}
    >
      {name}
      {at !== undefined ? <SenderTime at={at} /> : null}
    </Text>
  );
}

/** " · " and the clock time after a sender's name, a step lighter, as the web `SenderTime`. Nest it in the name's `Text`. */
function SenderTime({ at }: { at: number }) {
  return (
    <Text className="font-instrument-sans" style={{ fontWeight: "400", opacity: 0.7 }}>
      {` · ${formatClockTime(at)}`}
    </Text>
  );
}

/**
 * A teammate's bubble, as the web `UserTurnBubble` with `isOtherUser`: their
 * 20 avatar at the bottom left, 8 from a `bg-secondary` bubble whose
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

/**
 * Eva's plain-text reply (`isPlainTextReply`) as a teammate's bubble: the same
 * `SideBubble` with the Eva mark as the avatar, as the web `EvaTeammateTurn`.
 * With `fill`, the bubble takes the row width, for markdown with list items or
 * tables (`markdownFillsRow`).
 */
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

/** The Eva mark and "Eva" above a coordinator reply, as the web `EvaSenderRow`. */
export function EvaSenderRow({ at }: { at?: number }) {
  return <SenderRow icon={<IconEva title="Eva" size={16} />} name={BUBBLE_CHAT_NAME.coordinator} at={at} />;
}

/**
 * Ave's and Eva's reply bubble, as the web `TINTED_BUBBLE_CLASS`
 * (`rounded-surface bg-surface-secondary px-3 py-2`): `EVA_THEME.surfaceSecondary` fill, radius 16 on
 * every corner, `px-3 py-2`. `MessageContent` draws a fill and radius only for a user message, so
 * both are set here. The bubble takes the full row width unless `EvaReply` fits it: a bubble that
 * shrinks to its text (`self-start`) measures 0 wide around the markdown's `flex: 1` blocks, so the
 * text wrapped one character per line.
 */
export function AveReply({ children }: { children: ReactNode }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <MessageContent
      bubble="tint"
      className="px-3 py-2"
      style={{ backgroundColor: theme.surfaceSecondary, borderRadius: tokens.radius.lg }}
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

/**
 * One read-only message under "View message", as the web `ViewedMessage`: on
 * the left. Eva's plain-text reply is a teammate's message (name over bubble,
 * Eva mark). Otherwise its sender row (Eva or the task) over its bubble: Eva's
 * and Ave's bubble is `AveReply`; others get a teammate's bubble with no
 * avatar. The fixed width keeps markdown from wrapping one character per line
 * (`AveReply`).
 */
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
          className="px-3 py-2"
          style={{ backgroundColor: theme.secondary, borderRadius: tokens.radius.lg }}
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
        className="shrink px-4 py-3"
        style={joinsNext ? { backgroundColor: theme.secondary } : { backgroundColor: theme.secondary, borderBottomLeftRadius: 0 }}
      >
        {children}
      </MessageContent>
    </View>
  );
}
