const MOBILE_PANE_BUTTON_CLASS =
  "motion-press h-10 min-w-0 flex-1 truncate rounded-lg px-3 text-sm font-medium text-muted-foreground active:scale-[0.98] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/35 aria-pressed:bg-surface-secondary aria-pressed:text-foreground";

export interface MobilePaneLabels {
  left: string;
  right: string;
}

export function MobilePaneSwitcher({
  labels,
  showingRight,
  onSelect,
}: {
  labels: MobilePaneLabels;
  showingRight: boolean;
  onSelect: (pane: "left" | "right") => void;
}) {
  return (
    <div
      role="group"
      aria-label="Choose pane"
      className="flex shrink-0 items-center gap-1 border-b border-border p-1"
    >
      <button
        type="button"
        aria-pressed={!showingRight}
        onClick={() => onSelect("left")}
        className={MOBILE_PANE_BUTTON_CLASS}
      >
        {labels.left}
      </button>
      <button
        type="button"
        aria-pressed={showingRight}
        onClick={() => onSelect("right")}
        className={MOBILE_PANE_BUTTON_CLASS}
      >
        {labels.right}
      </button>
    </div>
  );
}
