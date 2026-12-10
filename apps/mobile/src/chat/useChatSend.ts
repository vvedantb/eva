import { api } from "@eva/backend";
import { browserTimeZone } from "@eva/shared/timeZone";
import { useMutation } from "convex/react";
import type { FunctionArgs } from "convex/server";

/** `chats.send` with the phone's time zone, which a project keeps for its coordinator. */
export function useChatSend() {
  const send = useMutation(api.chats.send);
  return (args: Omit<FunctionArgs<typeof api.chats.send>, "timeZone">) => send({ ...args, timeZone: browserTimeZone() });
}
