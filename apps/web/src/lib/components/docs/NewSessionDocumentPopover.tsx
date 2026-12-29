import { useState, type ReactElement } from "react";
import { FieldPopover } from "@/lib/components/FieldPopover";

/** New document on a chat: the app is the chat's, so it only asks a title. */
export function NewSessionDocumentPopover({
  onCreate,
  children,
}: {
  onCreate: (title: string) => Promise<boolean>;
  children: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  return (
    <FieldPopover
      open={open}
      onOpenChange={setOpen}
      opensFrom="trigger"
      align="end"
      label="Title"
      placeholder="e.g., Notes"
      submitLabel="Create"
      toastId="doc-create"
      onSubmit={onCreate}
      failureMessage={() => "Couldn't create the document"}
    >
      {children}
    </FieldPopover>
  );
}
