import { IconPlus } from "@tabler/icons-react";
import { useNewWork } from "@/lib/components/new-work/useNewWork";

/**
 * Chrome's new-tab button: one + at the end of the strip. It opens the New
 * dialog, which picks the app itself.
 */
export function SessionTabsNewMenu() {
  const newWork = useNewWork();
  return (
    <button
      type="button"
      aria-label="New"
      title="New"
      onClick={() => newWork.open()}
      className="flex size-7 max-sm:size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <IconPlus size={16} />
    </button>
  );
}
