import dayjs from "@eva/shared/dates";
import { RelativeDateTime } from "@vvedantb/ui";

export function SidebarRowTime({ at }: { at: number }) {
  return (
    <RelativeDateTime
      at={at}
      className="shrink-0 text-2xs text-muted-foreground"
    />
  );
}

/** When a To Do session starts by itself. */
export function SidebarScheduledTime({ at }: { at: number }) {
  const label = dayjs(at).format("MMM D, h:mm A");
  return (
    <span
      className="shrink-0 text-2xs tabular-nums text-muted-foreground"
      title={`Scheduled for ${label}`}
    >
      {label}
    </span>
  );
}
