import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { getUserDisplayName, taskSubscriptionView } from "@eva/shared/taskDetail";
import { IconBell, IconBellFilled } from "@tabler/icons-react-native";
import { SheetRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { FooterSheet } from "@/chat/ComposerFooter";
import { InitialsAvatar } from "@/ui/InitialsAvatar";
import { useScheme } from "@/ui/theme";

/**
 * The web header bell, on the chat header's rail: filled while you follow the
 * task, outline otherwise. It opens a sheet with a "You" row, then a row per
 * teammate; each row toggles that subscription. Subscribers hear about status
 * changes and PR events.
 */
export function TaskSubscribers({ taskId }: { taskId: Id<"agentTasks"> }) {
  const theme = EVA_THEME[useScheme()];
  const currentUserId = useQuery(api.auth.me, {});
  const users = useQuery(api.users.listAll);
  const subscribers = useQuery(api.taskSubscribers.listByTask, { taskId });
  const setSubscription = useMutation(api.taskSubscribers.setSubscription);
  const [open, setOpen] = useState(false);
  if (subscribers === undefined) return null;
  const { ids, isSubscribed, you, others } = taskSubscriptionView(
    subscribers.map((entry) => entry.userId),
    currentUserId,
    users,
  );
  const set = (args: { subscribed: boolean; userId?: Id<"users"> }) => {
    setSubscription({ taskId, ...args }).catch(() => toast.error("Couldn't change the subscription"));
  };
  const Bell = isSubscribed ? IconBellFilled : IconBell;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isSubscribed ? "Subscribed" : "Subscribe"}
        onPress={() => setOpen(true)}
        className="h-11 w-11 items-center justify-center rounded-full active:opacity-70"
      >
        <Bell size={18} color={isSubscribed ? theme.foreground : theme.mutedForeground} />
      </Pressable>
      <FooterSheet open={open} onOpenChange={setOpen} title="Subscribe">
        <SheetRow
          leading={you ? <InitialsAvatar user={you} size={20} /> : undefined}
          title="You"
          active={isSubscribed}
          multiple
          onPress={() => set({ subscribed: !isSubscribed })}
        />
        {others.length > 0 ? (
          <>
            <View className="mx-2 my-2 h-px" style={{ backgroundColor: theme.border }} />
            <Text className="font-instrument-sans-medium px-2 pb-1 text-sm" style={{ color: theme.mutedForeground }}>
              Subscribers
            </Text>
            {others.map((user) => (
              <SheetRow
                key={user._id}
                leading={<InitialsAvatar user={user} size={20} />}
                title={getUserDisplayName(user)}
                active={ids.has(user._id)}
                multiple
                onPress={() => set({ userId: user._id, subscribed: !ids.has(user._id) })}
              />
            ))}
          </>
        ) : null}
      </FooterSheet>
    </>
  );
}
