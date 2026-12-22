import type { MouseEvent } from "react";
import { useQuery } from "convex/react";
import { api } from "@eva/backend";

export function useOpenPrsOnGithub(): boolean {
  const flags = useQuery(api.auth.getExperimentalFlags);
  return flags?.openPrsOnGithub === true;
}

function isPlainLeftClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

export function useOpenPrOnGithubClick(): (
  event: MouseEvent<HTMLAnchorElement>,
  githubUrl: string,
) => void {
  const openPrsOnGithub = useOpenPrsOnGithub();
  return (event, githubUrl) => {
    if (!openPrsOnGithub || event.defaultPrevented) return;
    if (!isPlainLeftClick(event)) return;
    event.preventDefault();
    window.open(githubUrl, "_blank", "noopener,noreferrer");
  };
}
