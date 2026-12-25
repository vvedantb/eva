import type { ReactNode } from "react";
import { cn } from "@vvedantb/ui";

/** One row of the ledger: a time, a mark on the line, then the content. */
export function LedgerRow({
  time,
  mark,
  children,
  className,
}: {
  time?: ReactNode;
  mark?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative grid grid-cols-[2.5rem_1rem_minmax(0,1fr)] gap-x-2.5 pb-2.5",
        className,
      )}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-[3.625rem] w-px -translate-x-1/2 bg-border"
      />
      <span className="text-right text-2xs leading-5 tabular-nums text-muted-foreground">
        {time}
      </span>
      <span className="relative flex h-5 items-center justify-center">
        {mark ? <span className="flex bg-background py-0.5 md:bg-card">{mark}</span> : null}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
