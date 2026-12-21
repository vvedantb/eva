import { createContext, use, type MouseEvent } from "react";

export interface ChatTaskLinks {
  taskNumId: (taskId: string) => number | undefined;
  projectTaskNumId: (href: string) => number | undefined;
  openTask: (numId: number) => void;
}

const ChatTaskLinkContext = createContext<ChatTaskLinks | null>(null);

export const ChatTaskLinkProvider = ChatTaskLinkContext.Provider;

export function useChatTaskLinks() {
  return use(ChatTaskLinkContext);
}

export function isModifiedClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}) {
  return (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  );
}

export function useTaskTabLinkClick(taskId: string | undefined) {
  const links = useChatTaskLinks();
  return (event: MouseEvent) => {
    if (links === null || taskId === undefined) return;
    if (event.defaultPrevented || isModifiedClick(event)) return;
    const numId = links.taskNumId(taskId);
    if (numId === undefined) return;
    event.preventDefault();
    links.openTask(numId);
  };
}

export function useProjectTaskLinkClick(href: string) {
  const links = useChatTaskLinks();
  return (event: MouseEvent) => {
    if (links === null) return;
    if (event.defaultPrevented || isModifiedClick(event)) return;
    const numId = links.projectTaskNumId(href);
    if (numId === undefined) return;
    event.preventDefault();
    links.openTask(numId);
  };
}
