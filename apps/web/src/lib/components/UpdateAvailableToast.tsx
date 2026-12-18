import { useEffect } from "react";
import { startUpdateAvailableWatcher, toast } from "@vvedantb/ui";
import { convex } from "@/lib/convex";

export function UpdateAvailableToast() {
  useEffect(
    () =>
      startUpdateAvailableWatcher({
        origin: window.location.origin,
        toast,
        closeConvex: () => convex.close(),
        enabled: !import.meta.env.DEV,
      }),
    [],
  );

  return null;
}
