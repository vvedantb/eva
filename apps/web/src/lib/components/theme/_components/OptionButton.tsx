import { cn } from "@vvedantb/ui";

export function OptionButton({
  active,
  onClick,
  children,
  className,
  title,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className={cn(
        "flex max-sm:min-h-10 items-center gap-2 rounded-surface border px-2.5 py-2 text-xs font-medium transition-[background-color,border-color,color] sm:gap-2.5 sm:px-3.5 sm:py-2.5 sm:text-sm",
        active
          ? "border-border bg-primary/8 text-foreground"
          : "border-transparent bg-surface-secondary/40 text-muted-foreground hover:bg-surface-secondary/60 hover:text-foreground",
        className,
      )}
    >
      {children}
    </button>
  );
}
