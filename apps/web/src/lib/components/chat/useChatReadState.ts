import { useDocumentVisible } from "@vvedantb/ui";
import {
  useChatReadState as useSharedChatReadState,
  type ChatReadParentId,
} from "@eva/shared/chatReadState";

export function useChatReadState({
  parentId,
  active,
}: {
  parentId: ChatReadParentId | undefined;
  active: boolean;
}): { newSinceAt: number | undefined } {
  const visible = useDocumentVisible();
  return useSharedChatReadState({ parentId, active: active && visible });
}
