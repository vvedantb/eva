import { useQuery } from "convex/react";
import { api } from "@eva/backend";
import { MENTION_CHIP_CHAR, mentionTokensToChipLinks, parseMentionChipHref, type MentionChipKind } from "@eva/shared";
import { parseCitationSegments } from "@eva/shared/assistantCitation";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconX } from "@tabler/icons-react-native";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { Pressable, Text, View } from "react-native";
import { QuoteCard } from "@/chat/Quotes";
import type { ComposerPick } from "@/chat/useMentionComposer";
import { useScheme } from "@/ui/theme";

function useChipColors() {
  const theme = EVA_THEME[useScheme()];
  return { background: theme.mention, self: theme.mentionSelf, foreground: theme.mentionForeground };
}

const CHIP_TEXT = { fontSize: 12, lineHeight: 16, fontWeight: "500" } as const;

const TAPPABLE_CHIP_TEXT = { ...CHIP_TEXT, fontSize: 14, lineHeight: 20 } as const;

function chipText(kind: MentionChipKind, label: string): string {
  return `${MENTION_CHIP_CHAR[kind]}${label}`;
}

export function UserMessageText({ content }: { content: string }) {
  const segments = parseCitationSegments(content);
  if (!segments.some((segment) => segment.kind === "citation")) return <MessageMarkdown content={content} />;
  const ordered = [...segments.filter((segment) => segment.kind === "citation"), ...segments.filter((segment) => segment.kind === "text")];
  return (
    <View className="gap-4">
      {ordered.map((segment) =>
        segment.kind === "citation" ? (
          <View key={segment.id} className="gap-2">
            <QuoteCard text={segment.text} />
            {segment.comment ? <MessageMarkdown content={segment.comment} /> : null}
          </View>
        ) : segment.text.trim() ? (
          <MessageMarkdown key={segment.id} content={segment.text} />
        ) : null,
      )}
    </View>
  );
}

export function MessageMarkdown({ content }: { content: string }) {
  const colors = useChipColors();
  const currentUserId = useQuery(api.auth.me, {});
  return (
    <Markdown
      leading="normal"
      renderLink={(href, text) => {
        const chip = parseMentionChipHref(href);
        if (!chip) return undefined;
        return (
          <Text
            className="font-instrument-sans-medium"
            style={{
              ...CHIP_TEXT,
              color: colors.foreground,
              backgroundColor: chip.kind === "at" && chip.id === currentUserId ? colors.self : colors.background,
              borderRadius: 999,
            }}
          >
            {`\u00A0${chipText(chip.kind, text)}\u00A0`}
          </Text>
        );
      }}
    >
      {mentionTokensToChipLinks(content)}
    </Markdown>
  );
}

export function ComposerMentionChips({ picks, onRemove }: { picks: ComposerPick[]; onRemove: (pick: ComposerPick) => void }) {
  const colors = useChipColors();
  return picks.map((pick) => {
    const text = pick.token;
    return (
      <Pressable
        key={pick.token}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${text}`}
        hitSlop={{ top: 6, bottom: 6 }}
        onPress={() => onRemove(pick)}
        className="h-8 max-w-full flex-row items-center gap-1 rounded-full pl-2.5 pr-2 active:opacity-70"
        style={{ backgroundColor: colors.background }}
      >
        <Text numberOfLines={1} className="shrink font-instrument-sans-medium" style={{ ...TAPPABLE_CHIP_TEXT, color: colors.foreground }}>
          {text}
        </Text>
        <IconX size={12} color={colors.foreground} />
      </Pressable>
    );
  });
}
