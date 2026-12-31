import { useState, type ReactElement, type ReactNode } from "react";
import { useWhileMounted } from "@eva/shared/whileMounted";
import {
  Button,
  Input,
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
  Spinner,
} from "@vvedantb/ui";
import { IconSparkles } from "@vvedantb/ui/icons";
import { mutationError } from "@/lib/utils/mutationToast";

export interface FieldFormProps {
  initialValue?: string;
  label: string;
  placeholder?: string;
  hint?: ReactNode;
  submitLabel: string;
  allowEmpty?: boolean;
  onSubmit: (value: string) => Promise<boolean | null | void>;
  failureMessage: (error: Error) => string;
  onRegenerate?: {
    suggest: () => Promise<{ title: string }>;
    failureMessage: (error: Error) => string;
  };
  toastId: string;
}

/**
 * A one-field form in a popover, in place of a dialog. `opensFrom: "trigger"`
 * makes the child toggle it; "anchor" only places it under the child, for a
 * menu item or another control that sets `open`. `modal` keeps focus inside, for
 * a menu that cannot be told to leave it there.
 */
export function FieldPopover({
  open,
  onOpenChange,
  opensFrom,
  align = "start",
  modal = false,
  children,
  ...form
}: FieldFormProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opensFrom: "trigger" | "anchor";
  align?: "start" | "center" | "end";
  modal?: boolean;
  children: ReactElement;
}) {
  const Target = opensFrom === "trigger" ? PopoverTrigger : PopoverAnchor;
  return (
    <Popover open={open} onOpenChange={onOpenChange} modal={modal}>
      <Target asChild>{children}</Target>
      {open ? (
        <PopoverContent
          align={align}
          className="w-80 space-y-2 p-2"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <FieldForm {...form} onClose={() => onOpenChange(false)} />
        </PopoverContent>
      ) : null}
    </Popover>
  );
}

function FieldForm({
  initialValue = "",
  label,
  placeholder,
  hint,
  submitLabel,
  allowEmpty = false,
  onSubmit,
  failureMessage,
  onRegenerate,
  toastId,
  onClose,
}: FieldFormProps & { onClose: () => void }) {
  const [value, setValue] = useState(initialValue);
  const [phase, setPhase] = useState<"editing" | "regenerating" | "saving">(
    "editing",
  );
  const closeAfterSave = useWhileMounted(onClose);
  const trimmed = value.trim();
  const canSave = (allowEmpty || trimmed !== "") && phase === "editing";

  const save = () => {
    if (!canSave) return;
    setPhase("saving");
    onSubmit(trimmed).then(
      (saved) => {
        if (saved === false) setPhase("editing");
        else closeAfterSave();
      },
      (error: Error) => {
        mutationError(failureMessage(error), toastId);
        setPhase("editing");
      },
    );
  };

  const regenerate = (action: NonNullable<FieldFormProps["onRegenerate"]>) => {
    setPhase("regenerating");
    action.suggest().then(
      (suggestion) => {
        setValue(suggestion.title);
        setPhase("editing");
      },
      (error: Error) => {
        mutationError(action.failureMessage(error), `${toastId}-regenerate`);
        setPhase("editing");
      },
    );
  };

  return (
    <>
      <div className="flex items-center gap-1.5">
        <Input
          autoFocus
          aria-label={label}
          placeholder={placeholder}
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
      {hint ? (
        <p className="px-1 text-xs text-muted-foreground">{hint}</p>
      ) : null}
      <div className="flex justify-end">
        <Button size="sm" className="h-7" disabled={!canSave} onClick={save}>
          {phase === "saving" ? <Spinner size="sm" /> : submitLabel}
        </Button>
      </div>
    </>
  );
}
