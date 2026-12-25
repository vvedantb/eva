import { useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Spinner,
} from "@vvedantb/ui";
import { catchMutationError } from "@/lib/utils/mutationToast";

/** Add one variable. Pasting several lines into the key field hands them to `onBulkPaste`. */
export function AddEnvVarDialog({
  target,
  onClose,
  onUpsert,
  onBulkPaste,
}: {
  target: "sandbox" | "seed" | null;
  onClose: () => void;
  onUpsert:
    | ((
        key: string,
        value: string,
        sandboxExclude: boolean,
        seedOnly?: boolean,
      ) => Promise<void>)
    | undefined;
  onBulkPaste: (text: string) => void;
}) {
  const [keyInput, setKeyInput] = useState("");
  const [valueInput, setValueInput] = useState("");
  const [saving, setSaving] = useState(false);

  const close = () => {
    setKeyInput("");
    setValueInput("");
    onClose();
  };

  const add = async () => {
    if (!keyInput.trim() || !valueInput.trim() || !onUpsert) return;
    const seedOnly = target === "seed";
    setSaving(true);
    try {
      await catchMutationError(
        onUpsert(keyInput.trim(), valueInput, seedOnly, seedOnly),
        "Couldn't add variable",
        "env-var-add",
      );
      close();
    } catch {
      setSaving(false);
      return;
    }
    setSaving(false);
  };

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open && !saving) close();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {target === "seed" ? "Add Seed Variable" : "Add Variable"}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          <Input
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text");
              if (!text.includes("\n")) return;
              e.preventDefault();
              close();
              onBulkPaste(text);
            }}
            placeholder="e.g. API_KEY"
            className="font-mono text-xs"
            autoFocus
          />
          <Input
            value={valueInput}
            onChange={(e) => setValueInput(e.target.value)}
            placeholder="Enter value"
            className="font-mono text-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter") void add();
            }}
          />
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            size="sm"
            onClick={close}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => void add()}
            disabled={!keyInput.trim() || !valueInput.trim() || saving}
          >
            {saving ? <Spinner size="sm" /> : "Add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
