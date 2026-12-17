import { useEffect, useEffectEvent, useRef } from "react";
import { count, finish, record, sampled } from "../rum";

export function useFirstReady(name: "fileOpen" | "sidebar", ready: boolean, key: string = name) {
  const timer = useRef<number | null>(null);
  useEffect(() => {
    if (sampled) timer.current = performance.now();
  }, [key]);
  const display = useEffectEvent(() => {
    if (ready && timer.current !== null) {
      const start = timer.current;
      timer.current = null;
      requestAnimationFrame(() => record(name, performance.now() - start));
    }
  });
  useEffect(() => display(), [key, ready, name]);
}

export function useSearchTiming(ready: boolean, query: string) {
  const result = useEffectEvent(() => {
    if (ready) finish("search");
  });
  useEffect(() => result(), [ready, query]);
}

export function useChatTiming(
  parent: string | undefined, ready: boolean, user: string | undefined,
  assistant: string | undefined, text: string | undefined,
) {
  const pending = useRef<{ start: number; user?: string; assistant?: string; shown: boolean } | null>(null);
  useEffect(() => {
    pending.current = null;
  }, [parent]);
  useEffect(() => {
    count("chatCommits");
  });
  const opened = useEffectEvent(() => {
    if (ready) finish("chatOpen");
  });
  useEffect(() => opened(), [ready, parent]);
  const local = useEffectEvent(() => {
    if (!sampled || !user || !ready) return;
    const attempt = pending.current;
    if (!attempt || attempt.shown || user === attempt.user) return;
    attempt.shown = true;
    requestAnimationFrame(() => record("messageLocal", performance.now() - attempt.start));
  });
  useEffect(() => local(), [user, ready]);
  const stream = useEffectEvent(() => {
    if (!sampled || !assistant || !text || document.hidden) return;
    const start = performance.now();
    const attempt = pending.current;
    if (attempt && assistant !== attempt.assistant && start - attempt.start < 600000) {
      record("agentFirstText", start - attempt.start);
      pending.current = null;
    }
    requestAnimationFrame(() => record("streamFrame", performance.now() - start));
  });
  useEffect(() => stream(), [assistant, text]);
  return {
    sent() {
      if (sampled) pending.current = { start: performance.now(), user, assistant, shown: false };
    },
    failed() { pending.current = null; },
  };
}
