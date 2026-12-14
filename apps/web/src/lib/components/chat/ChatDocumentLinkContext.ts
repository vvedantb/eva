import { createContext, use } from "react";
import type { Id } from "@eva/backend";

export interface ChatDocumentLinks {
  repoId: Id<"githubRepos"> | undefined;
  openDocument: (docId: string) => void;
}

const ChatDocumentLinkContext = createContext<ChatDocumentLinks | null>(null);

export const ChatDocumentLinkProvider = ChatDocumentLinkContext.Provider;

export function useChatDocumentLinks() {
  return use(ChatDocumentLinkContext);
}
