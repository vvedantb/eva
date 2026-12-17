import type { ReactNode } from "react";
import { BUBBLE_CHAT_NAME } from "@eva/shared";
import { compactRelativeTime } from "@eva/shared/dates";
import { IconEva } from "@vvedantb/ui/brand";

/** An icon and a sender name above a bubble, with an optional time. */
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
      <span className="min-w-0 truncate font-medium">{name}</span>
      {at !== undefined ? (
        <span className="shrink-0">{compactRelativeTime(at)}</span>
      ) : null}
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
