import { EVA_THEME } from "@eva/shared/evaTheme";
import { MESSAGE_RATINGS, messageMenuLabel, sortMessageMenuActions, type MessageMenuActionKey } from "@eva/shared/messageMenu";
import {
  IconArrowBackUp,
  IconClipboard,
  IconCursorText,
  IconGitCompare,
  IconGitFork,
  IconLink,
  IconMessages,
  IconRefresh,
  IconThumbDown,
  IconThumbDownFilled,
  IconThumbUp,
  IconThumbUpFilled,
} from "@tabler/icons-react-native";
import type { MessageMenu, MessageSheetAction } from "@vvedantb/native-ui/ai";
import { toast } from "@vvedantb/native-ui/toast";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import type { Sentiment } from "@/chat/MessageDetails";
import type { TurnChangesTarget } from "@/chat/TurnChangesChip";
import { useScheme } from "@/ui/theme";

/** What a held message offers: each action is there only when it applies. */
export type HeldMessage = {
  text: string;
  link: string;
  rating?: { sentiment: Sentiment | undefined; onRate: (sentiment: Sentiment | null) => void };
  onFork?: () => void;
  onRetry?: () => void;
  turn?: TurnChangesTarget;
  onSelectText?: () => void;
  onReply?: () => void;
};

/**
 * A message's actions behind a press and hold, as iMessage (user choice):
 * the kit `Message` `menu`, with the reply's thumbs first in the pill above
 * the message, then the card below it in the shared `MESSAGE_MENU_ACTIONS`
 * order, the same as the web right-click menu. Select text quotes a part of a
 * reply; Restore is dimmed while the sandbox sleeps. `onRestore` opens the
 * restore confirm (`useTurnRestore`).
 */
export function useMessageMenu(onRestore: (turn: TurnChangesTarget) => void): (message: HeldMessage) => MessageMenu {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const copy = (value: string, done: string) =>
    void Clipboard.setStringAsync(value).then(
      () => toast.success(done),
      () => toast.error("Couldn't copy"),
    );
  const thumbIcons: Record<Sentiment, { icon: typeof IconThumbUp; chosenIcon: typeof IconThumbUp }> = {
    positive: { icon: IconThumbUp, chosenIcon: IconThumbUpFilled },
    negative: { icon: IconThumbDown, chosenIcon: IconThumbDownFilled },
  };

  return (message) => {
    const { rating, onFork, onRetry, turn, onSelectText, onReply } = message;
    const actions: Array<MessageSheetAction & { key: MessageMenuActionKey }> = [];
    const add = (key: MessageMenuActionKey, icon: MessageSheetAction["icon"], onPress: () => void, disabled?: boolean) =>
      actions.push({ key, label: messageMenuLabel(key), icon, onPress, ...(disabled ? { disabled } : {}) });
    if (onReply) add("reply", IconMessages, onReply);
    add("copy", IconClipboard, () => copy(message.text, "Copied"));
    if (onSelectText) add("select", IconCursorText, onSelectText);
    add("copy-link", IconLink, () => copy(message.link, "Link copied"));
    if (onFork) add("fork", IconGitFork, onFork);
    if (onRetry) add("retry", IconRefresh, onRetry);
    if (turn) {
      add("turn-diff", IconGitCompare, () =>
        router.push({
          pathname: "/chat/[target]/turn-diff",
          params: { target: turn.target, repoId: turn.repoId, base: turn.checkpoint.beforeSha, head: turn.checkpoint.afterSha },
        }),
      );
      add("turn-restore", IconArrowBackUp, () => onRestore(turn), !turn.sandboxRunning);
    }
    return {
      reactions: rating
        ? {
            items: MESSAGE_RATINGS.map(({ sentiment, label }) => {
              const { icon: Icon, chosenIcon: Chosen } = thumbIcons[sentiment];
              return {
                key: sentiment,
                label,
                selected: rating.sentiment === sentiment,
                render: (selected: boolean) =>
                  selected ? <Chosen size={22} color={theme.primary} /> : <Icon size={22} color={theme.mutedForeground} />,
              };
            }),
            onPress: (key: string) => {
              const option = MESSAGE_RATINGS.find((entry) => entry.sentiment === key);
              if (option) rating.onRate(rating.sentiment === option.sentiment ? null : option.sentiment);
            },
          }
        : undefined,
      actions: sortMessageMenuActions(actions),
    };
  };
}
