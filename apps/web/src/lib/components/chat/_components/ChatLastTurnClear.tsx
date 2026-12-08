import type { ReactNode } from "react";

/**
 * `ChatLastTurn` for a transcript whose content has `pb-12` (room for the
 * floating composer chips): its min-height subtracts 3rem, not the 0.75rem
 * `ChatLastTurn` assumes for `p-3`, so the scroll height stays unchanged.
 */
export function ChatLastTurnClear({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[calc(100cqh-3rem)] flex-col gap-3">
      {children}
    </div>
  );
}
