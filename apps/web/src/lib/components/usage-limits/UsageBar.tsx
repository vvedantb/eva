import { cn } from "@vvedantb/ui";
import { type UsageTone } from "@eva/shared/usageLimits";
import { USAGE_TONE_FILL_CLASS } from "./toneClasses";

interface UsageBarProps {
  utilization: number;
  tone: UsageTone;
  className?: string;
}

export function UsageBar({ utilization, tone, className }: UsageBarProps) {
  const ratio = Math.min(Math.max(utilization, 0), 100) / 100;

  return (
    <div
      aria-hidden
      className={cn(
        "relative h-1 w-full overflow-hidden rounded-full bg-surface-secondary",
        className,
      )}
    >
      <div
        className={cn(
          "absolute inset-0 origin-left transition-transform duration-[var(--motion-base)]",
          USAGE_TONE_FILL_CLASS[tone],
        )}
        style={{ transform: `scaleX(${ratio})` }}
      />
    </div>
  );
}
