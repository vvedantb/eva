import { api } from "@eva/backend";
import { getExpoPushToken, useExpoPushRegistration } from "@vvedantb/native-ui/push";
import { useMutation, useQuery } from "convex/react";
import { clearLastNotificationResponse, setBadgeCountAsync } from "expo-notifications";
import { useEffect } from "react";
import { openAppLink } from "@/push/openLink";

export function getPushToken({ ask }: { ask: boolean }): Promise<string | null> {
  return getExpoPushToken({ ask });
}

const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

export function usePush() {
  const register = useMutation(api.push.register);
  useExpoPushRegistration({
    register,
    onNotificationTap: ({ data }) => {
      openAppLink({
        chatTarget: text(data.target),
        threadRootId: text(data.thread),
        href: text(data.href),
        repoId: text(data.repoId),
      });
    },
  });
}

export function useAppBadge() {
  const count = useQuery(api.needsYou.list, {})?.length;
  useEffect(() => {
    if (count !== undefined) void setBadgeCountAsync(count);
  }, [count]);
}

export async function clearAppBadge(): Promise<void> {
  await setBadgeCountAsync(0);
}

/** Stops a remount from replaying the tap that last opened the app. */
export function forgetNotificationTap(): void {
  clearLastNotificationResponse();
}
