import { useEffect } from "react";
import { useQuery } from "convex/react";
import { api } from "@eva/backend";

export function BlurPidEffect() {
  const flags = useQuery(api.auth.getExperimentalFlags);
  const enabled = flags?.blurPid === true;

  useEffect(() => {
    const root = document.documentElement;
    if (enabled) {
      root.setAttribute("data-blur-pid", "");
    } else {
      root.removeAttribute("data-blur-pid");
    }
  }, [enabled]);

  return null;
}
