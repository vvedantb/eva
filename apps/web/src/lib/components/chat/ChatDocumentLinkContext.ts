import { createContext, use } from "react";

export interface ChatDocumentLinks {
  openDocument: (docId: string) => void;
}

const ChatDocumentLinkContext = createContext<ChatDocumentLinks | null>(null);

export const ChatDocumentLinkProvider = ChatDocumentLinkContext.Provider;

export function useChatDocumentLinks() {
  return use(ChatDocumentLinkContext);
}
