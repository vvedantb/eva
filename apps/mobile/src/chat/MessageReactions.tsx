import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { MessageReactionControl } from "@eva/shared/messageReactionMutations";
import { EVA_REACTOR, orderedReactors, type MessageReactionGroup, type MessageReactionKey } from "@eva/shared/messageReactions";
import { IconEva } from "@vvedantb/native-ui/brand";
import { UserAvatar } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { useQuery } from "convex/react";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { FooterSheet } from "@/chat/ComposerFooter";
import { useScheme } from "@/ui/theme";

/** The reactions on a message, one chip each. A tap adds or removes your own. */
export function MessageReactions({ reactions, className }: { reactions: MessageReactionControl; className?: string }) {
  const theme = EVA_THEME[useScheme()];
  const [shownKey, setShownKey] = useState<MessageReactionKey | null>(null);
  const shown = reactions.groups.find((group) => group.key === shownKey);
  if (reactions.groups.length === 0) return null;
  return (
    <View className={`flex-row flex-wrap gap-1 ${className ?? ""}`}>
      {reactions.groups.map((group) => (
        <Pressable
          key={group.key}
          accessibilityRole="button"
          accessibilityLabel={`${group.label}, ${group.by.length}`}
          accessibilityState={{ selected: group.mine }}
          hitSlop={8}
          accessibilityHint="Press and hold to see who reacted"
          onPress={() => reactions.onToggle(group.key)}
          onLongPress={() => setShownKey(group.key)}
          className="h-7 flex-row items-center gap-1 rounded-full px-2 active:opacity-70"
          style={{ backgroundColor: group.mine ? withAlpha(theme.primary, 0.12) : theme.secondary }}
        >
          <Text className="text-sm">{group.emoji}</Text>
          <Text className="text-xs" style={{ color: group.mine ? theme.primary : theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
            {group.by.length}
          </Text>
        </Pressable>
      ))}
      <FooterSheet open={shown !== undefined} onOpenChange={() => setShownKey(null)} title="Reactions">
        {shown ? <ReactorList group={shown} /> : null}
      </FooterSheet>
    </View>
  );
}

function ReactorList({ group }: { group: MessageReactionGroup<Id<"users">> }) {
  const theme = EVA_THEME[useScheme()];
  const viewerId = useQuery(api.auth.me, {});
  const ids = group.by.flatMap((id) => (id === EVA_REACTOR ? [] : [id]));
  const people = useQuery(api.users.getMany, ids.length > 0 ? { ids } : "skip");
  return (
    <View className="gap-1 px-2 pb-2">
      {orderedReactors(group.by, viewerId).map((id) => {
        const person = people?.find((user) => user._id === id);
        const name = id === EVA_REACTOR ? "Eva" : id === viewerId ? "You" : (person?.fullName ?? person?.firstName ?? "Someone");
        return (
          <View key={id} className="min-h-10 flex-row items-center gap-3">
            <View className="size-6 items-center justify-center">
              {id === EVA_REACTOR ? <IconEva size={24} /> : person ? <UserAvatar user={person} size={24} /> : null}
            </View>
            <Text className="font-instrument-sans text-sm" style={{ color: theme.foreground }}>
              {name}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
