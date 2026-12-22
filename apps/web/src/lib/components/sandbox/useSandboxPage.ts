import { useEffect, useRef, useState } from "react";
import {
  reduceSandboxPage,
  shownSandboxPage,
  type SandboxPage,
  type SandboxPageEvent,
} from "./sandboxPage";

export const SANDBOX_PAGE_RETRY_MS = 3000;

/** Holds one `SandboxPage`. Only one load runs at a time: `begin` aborts the one before it. */
export function useSandboxPage<T>(seed: T | null = null) {
  const [state, setState] = useState<SandboxPage<T>>(() =>
    seed === null ? { status: "idle" } : { status: "ready", page: seed },
  );
  const stateRef = useRef(state);
  const loadRef = useRef<AbortController | null>(null);

  const dispatch = (event: SandboxPageEvent<T>) => {
    stateRef.current = reduceSandboxPage(stateRef.current, event);
    setState(stateRef.current);
  };
  const cancel = () => {
    loadRef.current?.abort();
    loadRef.current = null;
  };
  const begin = (): AbortSignal => {
    cancel();
    const load = new AbortController();
    loadRef.current = load;
    return load.signal;
  };
  const shown = () => shownSandboxPage(stateRef.current);

  useEffect(
    () => () => {
      loadRef.current?.abort();
    },
    [],
  );

  return { state, dispatch, begin, cancel, shown };
}
