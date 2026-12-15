import { RelativeDateTime } from "@vvedantb/ui";

/** The trailing "5m" on a sidebar list row (sessions and projects). */
export function SidebarRowTime({ at }: { at: number }) {
  return (
    <RelativeDateTime
      at={at}
      className="shrink-0 text-2xs text-muted-foreground"
    />
  );
}
