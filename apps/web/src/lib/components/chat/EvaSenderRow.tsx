import type { ReactNode } from "react";
import { BUBBLE_CHAT_NAME } from "@eva/shared";
import { formatClockTime } from "@eva/shared/dayLabel";
import { IconEva } from "@vvedantb/ui/brand";

/** " · " and the clock time after a sender's name, a step lighter than the name. */
export function SenderTime({ at }: { at: number }) {
  return (
    <span className="shrink-0 text-muted-foreground/70">
      {` · ${formatClockTime(at)}`}
    </span>
  );
}

/** An icon and a sender name above a bubble, then " · " and the time when `at` is set. */
export function SenderRow({
  icon,
  name,
  at,
}: {
  icon: ReactNode;
  name: string;
  at?: number;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 px-1 text-2xs text-muted-foreground">
      {icon}
      <span className="flex min-w-0 whitespace-pre">
        <span className="truncate font-medium">{name}</span>
        {at !== undefined ? <SenderTime at={at} /> : null}
      </span>
    </div>
  );
}

/** The Eva mark and "Eva" above a coordinator reply, as a teammate's name row. */
export function EvaSenderRow({ at }: { at?: number }) {
  return (
    <SenderRow
      icon={<IconEva title="Eva" size={16} />}
      name={BUBBLE_CHAT_NAME.coordinator}
      at={at}
    />
  );
}
