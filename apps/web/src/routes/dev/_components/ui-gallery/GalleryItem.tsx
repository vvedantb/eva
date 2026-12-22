import type { ReactNode } from "react";
import { cn } from "@vvedantb/ui";

export function GalleryItem({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <span className="font-mono text-2xs leading-4 text-muted-foreground">
        {label}
      </span>
      {children}
    </div>
  );
}

export function GalleryGroup({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-sm font-medium text-foreground">{title}</h2>
      <div className={cn("flex flex-wrap items-start gap-6", className)}>
        {children}
      </div>
    </section>
  );
}
