import { cn } from "@vvedantb/ui";

export function ReportVideo({
  url,
  className,
}: {
  url: string;
  className?: string;
}) {
  return (
    <video
      src={url}
      controls
      playsInline
      preload="metadata"
      className={cn(
        "aspect-video w-full rounded-surface bg-surface-secondary",
        className,
      )}
    />
  );
}
