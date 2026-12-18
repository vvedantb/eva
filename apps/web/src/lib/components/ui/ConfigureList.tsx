import type { ReactNode } from "react";
import { IconChevronRight } from "@tabler/icons-react";
import {
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@vvedantb/ui";

export type ConfigureTone = "success" | "muted";

/** A titled group: heading above one rounded card of `ConfigureRow`s. */
export function ConfigureSection({
  title,
  action,
  children,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-3 px-1">
        <h3 className="text-sm font-medium">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ConfigureCard({ children }: { children: ReactNode }) {
  return <div className="rounded-surface bg-card p-1">{children}</div>;
}

/** One pressable row: leading logo, name, status line, and "Configure ›" when `configurable`. */
export function ConfigureRow({
  logo,
  title,
  mono = false,
  badge,
  status,
  tone,
  configurable,
  onOpen,
}: {
  logo?: ReactNode;
  title: string;
  mono?: boolean;
  badge?: ReactNode;
  status: string;
  tone: ConfigureTone;
  configurable: boolean;
  onOpen: () => void;
}) {
  return (
    <Button
      variant="ghost"
      onClick={onOpen}
      className="h-auto w-full justify-start gap-3 px-3 py-2.5 text-left font-normal"
    >
      {logo}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p
            className={cn(
              "truncate text-sm font-medium",
              mono && "font-mono",
            )}
          >
            {title}
          </p>
          {badge}
        </div>
        <p
          className={cn(
            "truncate text-sm",
            tone === "success" ? "text-success" : "text-muted-foreground",
            mono && "font-mono",
          )}
        >
          {status}
        </p>
      </div>
      {configurable ? (
        <span className="text-sm text-muted-foreground">Configure</span>
      ) : null}
      <IconChevronRight size={16} className="text-muted-foreground" />
    </Button>
  );
}

/** The Configure modal shell: logo and title, a status line, then the page's controls. */
export function ConfigureDialog({
  open,
  onClose,
  logo,
  title,
  mono = false,
  status,
  tone,
  children,
}: {
  open: boolean;
  onClose: () => void;
  logo?: ReactNode;
  title: string;
  mono?: boolean;
  status: string;
  tone: ConfigureTone;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle
            className={cn("flex items-center gap-2", mono && "font-mono")}
          >
            {logo}
            {title}
          </DialogTitle>
        </DialogHeader>
        <p
          className={cn(
            "text-sm",
            tone === "success" ? "text-success" : "text-muted-foreground",
          )}
        >
          {status}
        </p>
        {children}
      </DialogContent>
    </Dialog>
  );
}
