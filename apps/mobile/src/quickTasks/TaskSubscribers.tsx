import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { getUserDisplayName } from "@eva/shared/taskDetail";
import { IconBell, IconBellOff, IconUserPlus } from "@tabler/icons-react-native";
import { Button, SheetRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { FooterSheet } from "@/chat/ComposerFooter";
import { InitialsAvatar } from "@/ui/InitialsAvatar";
import { useScheme } from "@/ui/theme";

type User = FunctionReturnType<typeof api.users.listAll>[number];

/**
 * The web `TaskSubscribers`: Subscribe / Subscribed for you, the subscribers'
 * initials, and a + that opens "Manage subscribers" (everyone in the
 * workspace, each a toggle). Subscribers hear about status changes and PR
 * events.
 */
export function TaskSubscribers({
  taskId,
  users,
}: {
  taskId: Id<"agentTasks">;
  users: User[] | undefined;
}) {
  const theme = EVA_THEME[useScheme()];
  const currentUserId = useQuery(api.auth.me, {});
  const subscribers = useQuery(api.taskSubscribers.listByTask, { taskId });
  const setSubscription = useMutation(api.taskSubscribers.setSubscription);
  const [managing, setManaging] = useState(false);
  if (subscribers === undefined) return null;
  const ids = new Set<string>(subscribers.map((entry) => entry.userId));
  const subscribed = (users ?? []).filter((user) => ids.has(user._id));
  const isSubscribed = currentUserId ? ids.has(currentUserId) : false;
  const set = (args: { subscribed: boolean; userId?: Id<"users"> }) => {
    setSubscription({ taskId, ...args }).catch(() =>
      toast.error("Couldn't change the subscription"),
    );
  };
  return (
    <View className="flex-row flex-wrap items-center gap-2 px-2 pb-2">
      <Button
        variant={isSubscribed ? "secondary" : "outline"}
        size="sm"
        fullWidth={false}
        disabled={!currentUserId}
        leftIcon={
          isSubscribed ? (
            <IconBellOff size={14} color={theme.secondaryForeground} />
          ) : (
            <IconBell size={14} color={theme.foreground} />
          )
        }
        onPress={() => set({ subscribed: !isSubscribed })}
      >
        {isSubscribed ? "Subscribed" : "Subscribe"}
      </Button>
      {subscribed.length > 0 ? (
        <View
          accessible
          accessibilityLabel={`Subscribers: ${subscribed.map((user) => getUserDisplayName(user)).join(", ")}`}
          className="flex-row"
        >
          {subscribed.map((user, index) => (
            <View key={user._id} style={{ marginLeft: index === 0 ? 0 : -4 }}>
              <InitialsAvatar user={user} size={20} />
            </View>
          ))}
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Manage subscribers"
        onPress={() => setManaging(true)}
        className="size-11 items-center justify-center rounded-lg active:opacity-70"
      >
        <IconUserPlus size={16} color={theme.mutedForeground} />
      </Pressable>
      <FooterSheet
        open={managing}
        onOpenChange={setManaging}
        title="Manage subscribers"
      >
        {(users ?? []).map((user) => (
          <SheetRow
            key={user._id}
            leading={<InitialsAvatar user={user} size={20} />}
            title={getUserDisplayName(user)}
            active={ids.has(user._id)}
            multiple
            onPress={() =>
              set({ userId: user._id, subscribed: !ids.has(user._id) })
            }
          />
        ))}
      </FooterSheet>
    </View>
  );
}
