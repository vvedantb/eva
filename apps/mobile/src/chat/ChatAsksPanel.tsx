import { api, type Id } from "@eva/backend";
import { askCards, askReply } from "@eva/shared/asks";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Button } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { useQuery } from "convex/react";
import { Text, View } from "react-native";
import type { Quotes } from "@/chat/Quotes";
import type { useMentionComposer } from "@/chat/useMentionComposer";
import { useDismissNotification } from "@/inbox/useDismissNotification";
import { useScheme } from "@/ui/theme";

/** What teammates wait on the user for in this chat. */
export function ChatAsksPanel({
  chatId,
  quotes,
  composer,
  onOpenThread,
}: {
  chatId: Id<"sessionChats"> | undefined;
  quotes: Pick<Quotes, "items" | "add">;
  composer: Pick<ReturnType<typeof useMentionComposer>, "insertPerson">;
  onOpenThread: (rootId: string) => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const asks = useQuery(api.asks.listForChat, chatId ? { chatId } : "skip") ?? [];
  const dismiss = useDismissNotification();
  const cards = askCards(asks, quotes.items);
  if (cards.length === 0) return null;
  return (
    <View
      className="-mb-2 mx-6 rounded-t-2xl border border-b-0 pb-2 pl-2.5"
      style={{ backgroundColor: withAlpha(theme.muted, 0.5), borderColor: theme.border }}
    >
      {cards.map((ask) => (
        <View key={ask._id} className="flex-row items-center gap-1 py-1">
          <Text
            numberOfLines={1}
            className="min-w-0 flex-1 font-instrument-sans text-xs"
            style={{ color: theme.mutedForeground }}
          >
            <Text style={{ color: theme.foreground, fontWeight: "500" }}>{ask.name}</Text> {ask.text}
          </Text>
          <Button
            size="sm"
            variant="outline"
            fullWidth={false}
            onPress={() => {
              if (ask.threadRootId) {
                onOpenThread(ask.threadRootId);
                return;
              }
              const { quote, mention } = askReply(ask);
              if (quote) quotes.add(quote);
              if (mention) composer.insertPerson(mention);
            }}
          >
            Reply
          </Button>
          <Button size="sm" variant="ghost" fullWidth={false} onPress={() => void dismiss(ask._id).catch(() => undefined)}>
            Dismiss
          </Button>
        </View>
      ))}
    </View>
  );
}
