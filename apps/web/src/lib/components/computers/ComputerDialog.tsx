import { useState } from "react";
import { api, type Id } from "@eva/backend";
import { COMPUTER_COPY } from "@eva/shared/computers";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Spinner,
  toast,
} from "@vvedantb/ui";
import { IconCopy } from "@tabler/icons-react";
import { useAction, useMutation } from "convex/react";
import { catchMutationError } from "@/lib/utils/mutationToast";

export type ComputerDialogState =
  | { kind: "closed" }
  | { kind: "add" }
  | { kind: "install"; command: string }
  | { kind: "rename"; id: Id<"computers">; name: string }
  | { kind: "remove"; id: Id<"computers">; name: string };

interface ComputerDialogProps {
  state: ComputerDialogState;
  onStateChange: (state: ComputerDialogState) => void;
}

export function ComputerDialog({ state, onStateChange }: ComputerDialogProps) {
  const link = useAction(api.computersNode.link);
  const rename = useMutation(api.computers.rename);
  const remove = useMutation(api.computers.remove);
  const close = () => onStateChange({ kind: "closed" });

  return (
    <Dialog open={state.kind !== "closed"} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        {state.kind === "add" ? (
          <NameForm
            title={COMPUTER_COPY.add}
            submitLabel="Next"
            initialName=""
            onCancel={close}
            onSubmit={async (name) => {
              const { command } = await catchMutationError(
                link({ name }),
                "Couldn't add the computer",
                "computer-add",
              );
              onStateChange({ kind: "install", command });
            }}
          />
        ) : null}
        {state.kind === "rename" ? (
          <NameForm
            title="Rename computer"
            submitLabel="Save"
            initialName={state.name}
            onCancel={close}
            onSubmit={async (name) => {
              await catchMutationError(
                rename({ computerId: state.id, name }),
                "Couldn't rename the computer",
                "computer-rename",
              );
              close();
            }}
          />
        ) : null}
        {state.kind === "install" ? (
          <>
            <DialogHeader>
              <DialogTitle>Install on the computer</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">{COMPUTER_COPY.install}</p>
            <pre className="max-h-48 overflow-y-auto [scrollbar-gutter:stable] rounded-control bg-surface-secondary p-3 font-mono text-xs break-all whitespace-pre-wrap">
              {state.command}
            </pre>
            <DialogFooter>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(state.command)
                    .then(() => toast.success("Command copied"));
                }}
              >
                <IconCopy size={14} className="mr-1.5" />
                Copy
              </Button>
              <Button size="sm" onClick={close}>
                Done
              </Button>
            </DialogFooter>
          </>
        ) : null}
        {state.kind === "remove" ? (
          <>
            <DialogHeader>
              <DialogTitle>Remove computer</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              {COMPUTER_COPY.remove(state.name)}
            </p>
            <DialogFooter>
              <Button size="sm" variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  void catchMutationError(
                    remove({ computerId: state.id }),
                    "Couldn't remove the computer",
                    "computer-remove",
                  );
                  close();
                }}
              >
                Remove
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function NameForm({
  title,
  submitLabel,
  initialName,
  onCancel,
  onSubmit,
}: {
  title: string;
  submitLabel: string;
  initialName: string;
  onCancel: () => void;
  onSubmit: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const canSubmit = name.trim() !== "" && !busy;
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSubmit) return;
        setBusy(true);
        void onSubmit(name.trim()).catch(() => setBusy(false));
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <Input
        autoFocus
        aria-label="Name"
        placeholder="Old MacBook"
        maxLength={60}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <DialogFooter>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!canSubmit}>
          {busy ? <Spinner size="sm" /> : null}
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
