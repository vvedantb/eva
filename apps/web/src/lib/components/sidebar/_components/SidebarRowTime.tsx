import { RelativeDateTime } from "@vvedantb/ui";

export function SidebarRowTime({ at }: { at: number }) {
  return (
    <RelativeDateTime
      at={at}
      className="shrink-0 text-2xs text-muted-foreground"
    />
  );
}
