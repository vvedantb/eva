import { useId } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Spinner,
  cn,
} from "@vvedantb/ui";
import { findPastedSecrets, type SecretTarget } from "@eva/shared/pastedSecrets";
import { usePastedSecretsForm } from "@eva/shared/pastedSecretsForm";
import type { HeldPasteDialogProps, PasteGuard } from "./MentionEditor";

const MAX_ROWS_WITHOUT_SCROLL = 4;

/** Holds a paste with keys in it until the person says what to do. Closing the dialog pastes nothing. */
export function pastedSecretsGuard(target: SecretTarget): PasteGuard {
  return { target, hold: holdPaste, Dialog: PastedSecretsDialog };
}

function holdPaste(text: string) {
  const secrets = findPastedSecrets(text);
  return secrets.length > 0 ? { text, secrets } : null;
}

function PastedSecretsDialog({
  paste,
  target,
  onDone,
  onCancel,
}: HeldPasteDialogProps) {
  const form = usePastedSecretsForm(paste, target, onDone);
  const hintId = useId();

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !form.saving) onCancel();
      }}
    >
      <DialogContent className="max-w-md" data-testid="pasted-secrets">
        <form
          className="contents"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            form.save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{form.title}</DialogTitle>
            <DialogDescription>{form.description}</DialogDescription>
          </DialogHeader>
          <div
            className={cn(
              "flex flex-col gap-3",
              form.rows.length > MAX_ROWS_WITHOUT_SCROLL &&
                "max-h-[50dvh] overflow-y-auto [scrollbar-gutter:stable]",
            )}
          >
            {form.rows.map((row, index) => (
              <div key={index} className="flex flex-col gap-1">
                <Input
                  aria-label="Secret name"
                  aria-describedby={`${hintId}-${index}`}
                  className="font-mono text-xs"
                  spellCheck={false}
                  autoFocus={index === 0}
                  disabled={form.saving}
                  value={row.name}
                  onFocus={(event) => event.target.select()}
                  onChange={(event) => row.rename(event.target.value)}
                />
                <p id={`${hintId}-${index}`} className="text-xs text-muted-foreground">
                  {row.hint}
                </p>
              </div>
            ))}
          </div>
          {form.error ? (
            <p role="alert" className="text-xs text-destructive">
              {form.error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" size="sm" disabled={form.saving} onClick={form.pasteAsText}>
              Paste as text
            </Button>
            <Button type="submit" size="sm" disabled={!form.canSave}>
              {form.saving ? <Spinner size="sm" /> : "Save securely"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
