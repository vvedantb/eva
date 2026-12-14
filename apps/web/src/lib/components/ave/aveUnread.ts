import { useEffect } from "react";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { aveHasUnread } from "@eva/shared/ave";

export { aveHasUnread };
import { useDocumentVisible } from "@vvedantb/ui";

/** Both queries are shared with the launcher face and the chat through the cache. */
export function useAveUnread(): boolean {
  return aveHasUnread(
    useQuery(api.ave.getThread, {}),
    useQuery(api.ave.listMessages, {}),
  );
}

/** Marks Ave read while its chat is on screen: surface visible and tab visible. */
export function useMarkAveRead(visible: boolean) {
  const isActive = useDocumentVisible() && visible;
  const hasUnread = useAveUnread();
  const markRead = useMutation(api.ave.markRead);
  /* eslint-disable no-effect/no-event-handler --
     The trigger is Ave's run finishing on the server, which arrives as a
     live-query change; there is no local event to mark read from. Same
     reasoning as `useChatReadState`. */
  useEffect(() => {
    if (!isActive || !hasUnread) return;
    void markRead({});
  }, [isActive, hasUnread, markRead]);
  /* eslint-enable no-effect/no-event-handler */
}
