import { cn, Shimmer, Spinner } from "@vvedantb/ui";

export function SandboxStartupIndicator({
  label = "Invoking Eva",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 text-muted-foreground text-sm",
        className,
      )}
    >
      <Spinner size="sm" />
      <Shimmer as="span" duration={2.5} spread={1.5}>
        {label}
      </Shimmer>
    </div>
  );
}
