import {
  addCitation,
  ASSISTANT_CITATION_MAX_CHARS,
  citationPreview,
  createCitation,
  type AssistantCitation,
} from "@eva/shared/assistantCitation";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconQuote, IconX } from "@tabler/icons-react-native";
import {
  Button,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { useConversation } from "@vvedantb/native-ui/ai";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useScheme } from "@/ui/theme";

export function useQuotes() {
  const [items, setItems] = useState<AssistantCitation[]>([]);
  const [selecting, setSelecting] = useState<{ messageId: string; text: string } | null>(null);
  const add = (citation: AssistantCitation) => setItems((current) => addCitation(current, citation));
  return {
    items,
    add,
    remove: (id: string) => setItems((current) => current.filter((item) => item.id !== id)),
    drop: (sent: readonly AssistantCitation[]) => setItems((current) => current.filter((item) => !sent.includes(item))),
    select: (messageId: string, text: string) => setSelecting({ messageId, text }),
    sheet: (
      <SelectTextSheet
        key={selecting?.messageId ?? "none"}
        target={selecting}
        onClose={() => setSelecting(null)}
        onQuote={(citation) => {
          add(citation);
          setSelecting(null);
        }}
      />
    ),
  };
}

export type Quotes = ReturnType<typeof useQuotes>;

function SelectTextSheet({
  target,
  onClose,
  onQuote,
}: {
  target: { messageId: string; text: string } | null;
  onClose: () => void;
  onQuote: (citation: AssistantCitation) => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const text = target?.text ?? "";
  const selected = text.slice(selection.start, selection.end);

  const quote = () => {
    if (!target) return;
    const citation = createCitation({ messageId: target.messageId, text: selected });
    if (!citation) {
      toast.error(selected.trim().length > ASSISTANT_CITATION_MAX_CHARS ? "Selection is too long to quote" : "Couldn't quote that selection");
      return;
    }
    onQuote(citation);
  };

  return (
    <Sheet open={target !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent className="gap-3 px-4">
        <SheetHeader>
          <SheetTitle>Select text</SheetTitle>
          <SheetDescription>Highlight part of the reply, then tap Quote.</SheetDescription>
        </SheetHeader>
        <SheetBody>
          <TextInput
            value={text}
            multiline
            scrollEnabled={false}
            showSoftInputOnFocus={false}
            onChangeText={() => undefined}
            onSelectionChange={(event) => setSelection(event.nativeEvent.selection)}
            accessibilityLabel="Reply text"
            accessibilityHint="Select the part to quote"
            className="font-instrument-sans text-sm"
            style={{ color: theme.foreground, lineHeight: 20, padding: 0, textAlignVertical: "top" }}
            selectionColor={theme.primary}
          />
        </SheetBody>
        <SheetFooter>
          <Button disabled={selected.trim() === ""} leftIcon={<IconQuote size={16} color={theme.primaryForeground} />} onPress={quote}>
            Quote
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export function PendingQuotesPanel({ quotes }: { quotes: Pick<Quotes, "items" | "remove"> }) {
  const theme = EVA_THEME[useScheme()];
  if (quotes.items.length === 0) return null;
  return (
    <View
      className="-mb-2 mx-6 rounded-t-2xl border border-b-0 pb-2 pl-2.5"
      style={{
        backgroundColor: withAlpha(theme.muted, 0.5),
        borderColor: theme.border,
      }}
    >
      {quotes.items.map((quote) => (
        <View key={quote.id} className="flex-row items-center gap-1">
          <View className="min-w-0 flex-1 py-2">
            <QuoteCard text={quote.text} lines={2} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove quote: ${citationPreview(quote)}`}
            onPress={() => quotes.remove(quote.id)}
            className="size-11 items-center justify-center active:opacity-70"
          >
            <IconX size={16} color={theme.mutedForeground} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

export function QuoteCard({
  text,
  lines = 4,
  onPress,
}: {
  text: string;
  lines?: number;
  onPress?: () => void;
}) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={onPress ? `Show quoted message: ${text}` : undefined}
      className="flex-row gap-2 active:opacity-70"
    >
      <View className="w-0.5 rounded-full" style={{ backgroundColor: `${theme.foreground}38` }} />
      <Text numberOfLines={lines} className="min-w-0 flex-1 font-instrument-sans text-xs" style={{ color: theme.mutedForeground, lineHeight: 19 }}>
        {text}
      </Text>
    </Pressable>
  );
}

export function ReplyQuote({
  quote,
  rowIndex,
  onShown,
}: {
  quote: { messageId: string; text: string };
  rowIndex: (messageId: string) => number;
  onShown: (messageId: string) => void;
}) {
  const { scrollRef } = useConversation();
  const reduceMotion = useReducedMotion();
  return (
    <View className="mb-2">
      <QuoteCard
        text={quote.text}
        lines={2}
        onPress={() => {
          const row = rowIndex(quote.messageId);
          if (row >= 0) scrollRef.current?.scrollToIndex?.({ index: row, animated: !reduceMotion, viewPosition: 0.5 });
          onShown(quote.messageId);
        }}
      />
    </View>
  );
}
