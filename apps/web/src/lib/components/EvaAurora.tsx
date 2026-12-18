import { cn } from "@vvedantb/ui";

/**
 * Eva's brand glow (`eva-blob` in globals.css): three soft blobs drifting
 * behind the content of the nearest `relative isolate` parent. Transform
 * only, so it stays on the compositor.
 */
export function EvaAurora({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 -z-10 overflow-hidden",
        className,
      )}
    >
      <div className="eva-blob -top-[25%] -right-[15%] [--eva-blob-path:eva-blob-a] [--eva-blob-tone:var(--eva-brand-blue)]" />
      <div className="eva-blob top-[5%] -left-[20%] [--eva-blob-path:eva-blob-b] [--eva-blob-tone:var(--eva-brand-purple)]" />
      <div className="eva-blob -top-[30%] left-[20%] [--eva-blob-duration:9s] [--eva-blob-path:eva-blob-c] [--eva-blob-tone:var(--chart-5)]" />
    </div>
  );
}
