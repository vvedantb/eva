import type { Ref } from "react";

export function ChatNewDivider({ ref }: { ref?: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      role="separator"
      aria-label="New messages"
      className="flex items-center gap-3 py-1 select-none"
    >
      <span className="h-px flex-1 bg-primary/30" />
      <span className="text-2xs font-medium tracking-wide text-primary uppercase">
        New
      </span>
      <span className="h-px flex-1 bg-primary/30" />
    </div>
  );
}
