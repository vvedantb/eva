import { useState } from "react";

export function useLoadedFade(loading: boolean): string | undefined {
  const [shownLoading, setShownLoading] = useState(loading);
  if (loading && !shownLoading) setShownLoading(true);
  return !loading && shownLoading
    ? "animate-in fade-in duration-300"
    : undefined;
}
