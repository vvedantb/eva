import type { ReactNode } from "react";

export const FIELD_TEXT_CLASS = "text-sm";

export const FIELD_TRIGGER_CLASS =
  "h-10 border-0 shadow-none bg-transparent px-2 focus:ring-0 focus:ring-offset-0 hover:bg-surface-secondary/60 rounded-lg text-sm [&>svg:last-child]:hidden";

export const FIELD_ROW_CLASS =
  "flex items-center min-h-10 rounded-lg px-2 transition-colors hover:bg-surface-secondary/50";

export function FieldsSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-0.5">
      <p
        className={`px-2 pb-1 font-medium text-muted-foreground ${FIELD_TEXT_CLASS}`}
      >
        {title}
      </p>
      {children}
    </div>
  );
}
