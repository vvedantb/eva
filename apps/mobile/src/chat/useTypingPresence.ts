import { api, type Id } from "@eva/backend";
import {
  createTypingSignal,
  typingUsersFrom,
  type TypingUser,
} from "@eva/shared/typingPresence";
import { usePresence } from "@convex-dev/presence/react-native";
import { useMutation } from "convex/react";
import { useEffect, useState } from "react";

export function useTypingPresence(
  roomId: string,
  userId: Id<"users"> | null | undefined,
): {
  typingUsers: TypingUser[];
  onActivity: () => void;
  stopTyping: () => void;
} {
  const members = usePresence(api.presence, roomId, userId ?? "");
  const updateTyping = useMutation(api.presence.updateTyping);
  const [signal] = useState(() =>
    createTypingSignal((room, isTyping) => {
      updateTyping({ roomId: room, isTyping }).catch(() => undefined);
    }),
  );
  useEffect(() => signal.stop, [signal, roomId]);
  return {
    typingUsers: typingUsersFrom(members, userId ?? undefined),
    onActivity: () => {
      if (userId) signal.activity(roomId);
    },
    stopTyping: signal.stop,
  };
}
