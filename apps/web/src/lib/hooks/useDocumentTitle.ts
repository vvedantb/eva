import { useEffect, useSyncExternalStore } from "react";
import { useMatches } from "@tanstack/react-router";

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    title?: string;
  }
}

const FALLBACK_TITLE = "Eva - Your New Coworker";

let entityTitle: string | null = null;
let entityOwner: object | null = null;
let unreadCount = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify() {
  for (const listener of listeners) listener();
}

export function readEntityTitle(): string | null {
  return entityTitle;
}

function readUnreadCount(): number {
  return unreadCount;
}

function setEntityTitle(title: string | null, owner: object | null) {
  entityOwner = owner;
  if (entityTitle === title) return;
  entityTitle = title;
  notify();
}

export function publishEntityTitle(title: string): () => void {
  const owner = {};
  setEntityTitle(title, owner);
  return () => {
    if (entityOwner === owner) setEntityTitle(null, null);
  };
}

export function setDocumentUnreadCount(count: number) {
  if (unreadCount === count) return;
  unreadCount = count;
  notify();
}

export function composeDocumentTitle({
  section,
  entity,
  unread,
}: {
  section: string | null;
  entity: string | null;
  unread: number;
}): string {
  if (entity === null && section === null) return FALLBACK_TITLE;

  const count = unread > 0 ? `(${unread}) ` : "";
  const parts: string[] = [];
  if (entity !== null) parts.push(entity);
  if (section !== null) parts.push(section);
  return `${count}${parts.join(" · ")} | Eva`;
}

export function useDocumentTitle() {
  const section = useMatches({
    select: (matches) =>
      matches.reduce<string | null>(
        (deepest, match) => match.staticData.title ?? deepest,
        null,
      ),
  });
  const entity = useSyncExternalStore(
    subscribe,
    readEntityTitle,
    readEntityTitle,
  );
  const unread = useSyncExternalStore(
    subscribe,
    readUnreadCount,
    readUnreadCount,
  );

  const title = composeDocumentTitle({ section, entity, unread });

  useEffect(() => {
    document.title = title;
  }, [title]);
}

export function useEntityDocumentTitle(
  title: string | null | undefined,
  enabled = true,
) {
  useEffect(() => {
    if (!enabled || title === null || title === undefined) return;
    return publishEntityTitle(title);
  }, [title, enabled]);
}
