import type { ComponentProps } from "react";
import { Button, chatInputContainerClass, cn } from "@vvedantb/ui";

const COMPOSER_CHIP_CLASS = `mb-2 flex h-6 gap-1.5 px-2.5 ${chatInputContainerClass} hover:bg-[color-mix(in_srgb,var(--segment)_85%,transparent)] hover:text-foreground dark:hover:bg-white/24 in-data-[surface=flat]:border in-data-[surface=flat]:hover:bg-surface-secondary!`;

/** The pill on the top edge of the chat box. Every chip there uses it, so they share one height. */
export function ComposerChip({
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant" | "size" | "shape">) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn(COMPOSER_CHIP_CLASS, className)}
      {...props}
    />
  );
}
