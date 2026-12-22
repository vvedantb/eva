import { useEffect } from "react";
import { shouldFireAutoWake } from "./idleWake";

export function SandboxAutoWake({
  wakeKey,
  onWake,
}: {
  wakeKey: string;
  onWake: () => void;
}) {
  useEffect(() => {
    if (shouldFireAutoWake(wakeKey, Date.now())) onWake();
  }, [wakeKey, onWake]);
  return null;
}
