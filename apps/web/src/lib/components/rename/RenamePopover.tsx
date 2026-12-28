import { useRef, useState, type ReactElement } from "react";
import { useWhileMounted } from "@eva/shared/whileMounted";
import {
  Button,
  convexErrorMessage,
  Input,
  Popover,
  PopoverAnchor,
  PopoverContent,
  Spinner,
} from "@vvedantb/ui";
import { IconSparkles } from "@vvedantb/ui/icons";
import { mutationError } from "@/lib/utils/mutationToast";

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
    close: () => setOpen(false),
  };
}

interface RenameFormProps {
  noun: string;
  title: string;
  onSave: (title: string) => Promise<null>;
  /** Suggests a title to fill the field with. Nothing saves until Save. */
  onRegenerate?: () => Promise<{ title: string }>;
}

/** The rename form, shown under the row or button it renames. */
export function RenamePopover({
  rename,
  align = "start",
  children,
  ...form
}: RenameFormProps & {
  rename: ReturnType<typeof useRenamePopover>;
  align?: "start" | "end";
  children: ReactElement;
}) {
  return (
    <Popover
      open={rename.open}
      onOpenChange={(open) => {
        if (!open) rename.close();
      }}
    >
      <PopoverAnchor asChild>{children}</PopoverAnchor>
      {rename.open ? (
        <PopoverContent
          align={align}
          className="w-80 space-y-2 p-2"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <RenameForm {...form} onClose={rename.close} />
        </PopoverContent>
      ) : null}
    </Popover>
  );
}

function RenameForm({
  noun,
  title,
  onSave,
  onRegenerate,
  onClose,
}: RenameFormProps & { onClose: () => void }) {
  const [value, setValue] = useState(title);
  const [phase, setPhase] = useState<"editing" | "regenerating" | "saving">(
    "editing",
  );
  const closeAfterSave = useWhileMounted(onClose);
  const trimmed = value.trim();
  const canSave = trimmed !== "" && phase === "editing";

  const save = () => {
    if (!canSave) return;
    setPhase("saving");
    onSave(trimmed).then(closeAfterSave, () => {
      mutationError(`Couldn't rename ${noun}`, `${noun}-rename`);
      setPhase("editing");
    });
  };

  const regenerate = (suggest: () => Promise<{ title: string }>) => {
    setPhase("regenerating");
    suggest().then(
      (suggestion) => {
        setValue(suggestion.title);
        setPhase("editing");
      },
      (error) => {
        mutationError(
          convexErrorMessage(error, "Couldn't regenerate title"),
          `${noun}-regenerate-title`,
        );
        setPhase("editing");
      },
    );
  };

  return (
    <>
      <div className="flex items-center gap-1.5">
        <Input
          autoFocus
          aria-label="Title"
          value={value}
          disabled={phase === "regenerating"}
          onFocus={(event) => event.target.select()}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            save();
          }}
        />
        {onRegenerate ? (
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Regenerate title"
            title="Regenerate title"
            disabled={phase !== "editing"}
            onClick={() => regenerate(onRegenerate)}
          >
            {phase === "regenerating" ? (
              <Spinner size="sm" />
            ) : (
              <IconSparkles size={14} />
            )}
          </Button>
        ) : null}
      </div>
      <div className="flex justify-end">
        <Button size="sm" className="h-7" disabled={!canSave} onClick={save}>
          {phase === "saving" ? <Spinner size="sm" /> : "Save"}
        </Button>
      </div>
    </>
  );
}
