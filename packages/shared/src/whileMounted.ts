import { useEffect, useRef } from "react";

/**
 * Wraps the action a form runs when its save ends. The action does nothing once
 * the form is gone, so a late save cannot close the dialog that replaced it.
 */
export function useWhileMounted(action: () => void): () => void {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return () => {
    if (mounted.current) action();
  };
}
