import { createContext, use, type MouseEvent } from "react";

/**
 * A project coordinator chat's task links: `taskNumId` is the numId of one of
 * the project's tasks (else undefined), and `openTask` opens it as a chat tab,
 * the action the Tasks panel uses.
 */
export interface ChatTaskLinks {
  taskNumId: (taskId: string) => number | undefined;
  openTask: (numId: number) => void;
}

const ChatTaskLinkContext = createContext<ChatTaskLinks | null>(null);

export const ChatTaskLinkProvider = ChatTaskLinkContext.Provider;

export function useChatTaskLinks() {
  return use(ChatTaskLinkContext);
}

/** A click that should open a real browser tab or window. */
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

/**
 * The `onClick` of a link to `taskId`: in a project chat, a task of that
 * project opens as its chat tab. A modified click, or a link to any other
 * task, follows the link.
 */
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
