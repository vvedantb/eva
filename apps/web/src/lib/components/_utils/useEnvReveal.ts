import { useReducer, useRef, useState } from "react";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { transitionReveal } from "./envReveal";

/** Reveal and copy state for env var values, keyed by var key; failures show a toast. */
export function useEnvReveal(
  onReveal: ((key: string) => Promise<string | null>) | undefined,
) {
  const [reveals, dispatch] = useReducer(transitionReveal, new Map());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const hide = (key: string) => dispatch({ type: "hide", key });

  const toggle = async (key: string) => {
    if (!onReveal) return;
    if (reveals.has(key)) {
      hide(key);
      return;
    }
    const token = Symbol();
    dispatch({ type: "start", key, token });
    const value = await catchMutationError(
      onReveal(key),
      "Couldn't reveal variable",
      "env-reveal",
    ).catch(() => null);
    dispatch({ type: "finish", key, token, value });
  };

  const copy = async (key: string) => {
    if (!onReveal) return;
    const value = await catchMutationError(
      onReveal(key),
      "Couldn't copy variable",
      "env-copy",
    ).catch(() => null);
    if (value === null) return;
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopiedKey(null), 1500);
  };

  return {
    visibleValue: (key: string) => {
      const state = reveals.get(key);
      return state?.phase === "visible" ? state.value : undefined;
    },
    loading: (key: string) => reveals.get(key)?.phase === "loading",
    copiedKey,
    hide,
    toggle,
    copy,
  };
}
