import { cn } from "@vvedantb/ui";
import { statusMeta } from "@/lib/components/reviews/_components/prOverviewMeta";

export function PrRow({
  status,
  draft,
  title,
  number,
  branch,
}: {
  status: "open" | "closed" | "merged";
  draft: boolean;
  title: string | undefined;
  number: number;
  branch: string | undefined;
}) {
  const state = statusMeta(status, draft);
  const StateIcon = state.icon;
  return (
    <>
      <StateIcon
        size={14}
        aria-label={state.label}
        className={cn("mt-0.5 shrink-0", state.textClassName)}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-foreground">
          {title ?? `Pull request #${number}`}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          #{number}
          {branch === undefined ? null : ` · ${branch}`}
        </span>
      </span>
    </>
  );
}
