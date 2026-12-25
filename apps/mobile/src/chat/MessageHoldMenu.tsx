import type { MessageReactionControl } from "@eva/shared/messageReactionMutations";
import { MESSAGE_REACTION_KEYS, MESSAGE_REACTIONS } from "@eva/shared/messageReactions";
import { MESSAGE_RATINGS, messageMenuLabel, sortMessageMenuActions, type MessageMenuActionKey } from "@eva/shared/messageMenu";
import {
  IconArrowBackUp,
  IconClipboard,
  IconCursorText,
  IconGitCompare,
  IconGitFork,
  IconLink,
  IconMessages,
  IconQuote,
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
import { Text } from "react-native";
import type { Sentiment } from "@/chat/MessageDetails";
import type { TurnChangesTarget } from "@/chat/TurnChangesChip";

export type HeldMessage = {
  text: string;
  link: string;
  reactions?: MessageReactionControl;
  rating?: { sentiment: Sentiment | undefined; onRate: (sentiment: Sentiment | null) => void };
  onFork?: () => void;
  onRetry?: () => void;
  turn?: TurnChangesTarget;
  onSelectText?: () => void;
  onQuoteReply?: () => void;
  onReply?: () => void;
};

export function useMessageMenu(onRestore: (turn: TurnChangesTarget) => void): (message: HeldMessage) => MessageMenu {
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
    const { reactions, rating, onFork, onRetry, turn, onSelectText, onQuoteReply, onReply } = message;
    const actions: Array<MessageSheetAction & { key: MessageMenuActionKey }> = [];
    const add = (key: MessageMenuActionKey, icon: MessageSheetAction["icon"], onPress: () => void, disabled?: boolean) =>
      actions.push({ key, label: messageMenuLabel(key), icon, onPress, ...(disabled ? { disabled } : {}) });
    if (onQuoteReply) add("quote-reply", IconQuote, onQuoteReply);
    if (onReply) add("reply", IconMessages, onReply);
    if (rating) {
      for (const { sentiment, action } of MESSAGE_RATINGS) {
        const chosen = rating.sentiment === sentiment;
        const { icon, chosenIcon } = thumbIcons[sentiment];
        add(action, chosen ? chosenIcon : icon, () => rating.onRate(chosen ? null : sentiment));
      }
    }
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
      reactions: reactions
        ? {
            items: MESSAGE_REACTION_KEYS.map((key) => ({
              key,
              label: MESSAGE_REACTIONS[key].label,
              selected: reactions.groups.some((group) => group.key === key && group.mine),
              render: () => <Text style={{ fontSize: 24 }}>{MESSAGE_REACTIONS[key].emoji}</Text>,
            })),
            onPress: (pressed: string) => {
              const key = MESSAGE_REACTION_KEYS.find((entry) => entry === pressed);
              if (key) reactions.onToggle(key);
            },
          }
        : undefined,
      actions: sortMessageMenuActions(actions),
    };
  };
}
