import { BUBBLE_CHAT_NAME, type ViewedMessageSender } from "@eva/shared";
import { EVA_TEAMMATE_NAME, isPlainTextReply } from "@eva/shared/evaReply";
import { compactRelativeTime } from "@eva/shared/dates";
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

export const TEAMMATE_SIDE: ViewStyle = { alignSelf: "flex-start", alignItems: "flex-start" };

export const TEAMMATE_FOOTER_INSET = "pl-6";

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

export function EvaTeammateBubble({ joinsNext, fill, children }: { joinsNext: boolean; fill: boolean; children: ReactNode }) {
  return (
    <SideBubble avatar={<IconEva title="Eva" size={16} />} joinsNext={joinsNext} className={fill ? "w-full" : undefined}>
      {children}
    </SideBubble>
  );
}

export function SenderRow({ icon, name, at }: { icon: ReactNode; name: string; at?: number }) {
  const theme = EVA_THEME[useScheme()];
  const textStyle = { fontSize: 11, lineHeight: 16, color: theme.mutedForeground };
  return (
    <View className="flex-row items-center gap-2 px-1">
      {icon}
      <Text numberOfLines={1} className="font-instrument-sans-medium shrink" style={{ ...textStyle, fontWeight: "500" }}>
        {name}
      </Text>
      {at !== undefined ? (
        <Text className="font-instrument-sans" style={textStyle}>
          {compactRelativeTime(at)}
        </Text>
      ) : null}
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
      className="px-3 py-2"
      style={{ backgroundColor: theme.surfaceSecondary, borderRadius: tokens.radius.lg }}
    >
      {children}
    </MessageContent>
  );
}

export function markdownFillsRow(content: string): boolean {
  return /^\s*(?:[-*+]|\d+[.)])\s|^\s*\||\|\s*:?-{3}|^\s*(?:```|~~~)/m.test(content);
}

export function EvaReply({ fit, children }: { fit: boolean; children: ReactNode }) {
  return fit ? (
    <View className="min-w-0 max-w-full self-start">
      <AveReply>{children}</AveReply>
    </View>
  ) : (
    <AveReply>{children}</AveReply>
  );
}

export function ViewedMessage({ sender, at, content }: { sender: ViewedMessageSender; at?: number; content: string }) {
  const theme = EVA_THEME[useScheme()];
  const prose = <Markdown renderLink={renderChatLink}>{content}</Markdown>;
  if (sender.kind === "eva" && isPlainTextReply({ content })) {
    return (
      <View className="gap-0.5 self-start" style={{ width: "95%" }}>
        <TeammateName name={EVA_TEAMMATE_NAME} />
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
