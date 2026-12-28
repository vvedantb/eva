import { useRef, useState, type ReactElement } from "react";
import { convexErrorMessage } from "@vvedantb/ui";
import { FieldPopover } from "@/lib/components/FieldPopover";

/**
 * Opens a rename popover from a menu item. The item calls `request`, and the
 * menu passes `onMenuCloseAutoFocus` to its content: the popover opens once the
 * menu has closed, so the menu cannot take the focus back and close it.
 */
export function useRenamePopover() {
  const [open, setOpen] = useState(false);
  const requested = useRef(false);
  return {
    open,
    request: () => {
      requested.current = true;
    },
    onMenuCloseAutoFocus: (event: Event) => {
      if (!requested.current) return;
      requested.current = false;
      event.preventDefault();
      setOpen(true);
    },
    show: () => setOpen(true),
    setOpen,
  };
}

/** The rename popover, shown under the row or button it renames. */
export function RenamePopover({
  noun,
  title,
  onSave,
  onRegenerate,
  rename,
  align,
  children,
}: {
  noun: string;
  title: string;
  onSave: (title: string) => Promise<null>;
  onRegenerate?: () => Promise<{ title: string }>;
  rename: ReturnType<typeof useRenamePopover>;
  align?: "start" | "end";
  children: ReactElement;
}) {
  return (
    <FieldPopover
      open={rename.open}
      onOpenChange={rename.setOpen}
      opensFrom="anchor"
      align={align}
      initialValue={title}
      label="Title"
      submitLabel="Save"
      toastId={`${noun}-rename`}
      onSubmit={onSave}
      failureMessage={() => `Couldn't rename ${noun}`}
      onRegenerate={
        onRegenerate && {
          suggest: onRegenerate,
          failureMessage: (error) =>
            convexErrorMessage(error, "Couldn't regenerate title"),
        }
      }
    >
      {children}
    </FieldPopover>
  );
}
