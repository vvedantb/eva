import { api } from "@eva/backend";
import { aveHasUnread } from "@eva/shared/ave";
import { useMutation, useQuery } from "convex/react";
// oxlint-disable-next-line no-restricted-imports -- Ave's run finishing arrives as a live-query change; there is no local event to mark it read from.
import { useEffect } from "react";
import { useAppActive } from "@/ui/appState";

/** Ave replied since the chat was last on screen (`aveHasUnread`), as the web launcher's dot. */
export function useAveUnread(): boolean {
  return aveHasUnread(useQuery(api.ave.getThread, {}), useQuery(api.ave.listMessages, {}));
}

/** Marks Ave read while its chat is on screen and the app is in the foreground, as the web. */
export function useMarkAveRead(visible: boolean) {
  const active = useAppActive() && visible;
  const hasUnread = useAveUnread();
  const markRead = useMutation(api.ave.markRead);
  /* eslint-disable no-effect/no-event-handler --
     The trigger is Ave's run finishing on the server, a live-query change;
     there is no local event to mark read from. */
  useEffect(() => {
    if (!active || !hasUnread) return;
    void markRead({});
  }, [active, hasUnread, markRead]);
  /* eslint-enable no-effect/no-event-handler */
}
