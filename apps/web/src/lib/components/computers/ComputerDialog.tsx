import { useState } from "react";
import { api, type Id } from "@eva/backend";
import {
  COMPUTER_COPY,
  SETUP_SYSTEMS,
  computerStatus,
  uninstallCommand,
  type ComputerFacts,
  type SetupSystem,
} from "@eva/shared/computers";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Spinner,
  Tabs,
  TabsList,
  TabsTrigger,
  toast,
} from "@vvedantb/ui";
import { IconCircleCheck, IconCopy } from "@tabler/icons-react";
import { useMutation } from "convex/react";
import { catchMutationError } from "@/lib/utils/mutationToast";

export type ComputerDialogState =
  | { kind: "closed" }
  | { kind: "adding" }
  | { kind: "install"; id: Id<"computers">; commands: Record<SetupSystem, string> }
  | { kind: "rename"; id: Id<"computers">; name: string }
  | { kind: "remove"; id: Id<"computers">; name: string; platform: string | undefined };

interface ComputerDialogProps {
  state: ComputerDialogState;
  onStateChange: (state: ComputerDialogState) => void;
  computers: ReadonlyArray<ComputerFacts & { _id: Id<"computers"> }>;
  now: number;
}

export function ComputerDialog({ state, onStateChange, computers, now }: ComputerDialogProps) {
  const rename = useMutation(api.computers.rename);
  const remove = useMutation(api.computers.remove);
  const close = () => onStateChange({ kind: "closed" });

  return (
    <Dialog open={state.kind !== "closed"} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        {state.kind === "adding" ? (
          <>
            <DialogHeader>
              <DialogTitle>{COMPUTER_COPY.add}</DialogTitle>
            </DialogHeader>
            <div className="flex justify-center py-8">
              <Spinner size="lg" />
            </div>
          </>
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
          <InstallSteps
            commands={state.commands}
            computer={computers.find(({ _id }) => _id === state.id)}
            now={now}
            onClose={close}
          />
        ) : null}
        {state.kind === "remove" ? (
          <>
            <DialogHeader>
              <DialogTitle>Remove computer</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              {COMPUTER_COPY.remove(state.name)}
            </p>
            {state.platform === undefined ? null : (
              <>
                <p className="text-sm text-muted-foreground">
                  {COMPUTER_COPY.uninstall(state.name)}
                </p>
                <UninstallCommand command={uninstallCommand(state.platform)} />
              </>
            )}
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

function thisSystem(): SetupSystem {
  return /mac|linux|x11|cros/i.test(navigator.userAgent) &&
    !/iphone|ipad|android/i.test(navigator.userAgent)
    ? "unix"
    : "windows";
}

function InstallSteps({
  commands,
  computer,
  now,
  onClose,
}: {
  commands: Record<SetupSystem, string>;
  computer: ComputerFacts | undefined;
  now: number;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState(thisSystem);
  const system = SETUP_SYSTEMS.find(({ value }) => value === picked) ?? SETUP_SYSTEMS[0];
  const command = commands[system.value];
  const status = computer && computerStatus(computer, now);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{COMPUTER_COPY.add}</DialogTitle>
      </DialogHeader>
      <Tabs
        value={system.value}
        onValueChange={(value) =>
          setPicked(SETUP_SYSTEMS.find((option) => option.value === value)?.value ?? picked)
        }
      >
        <TabsList size="sm">
          {SETUP_SYSTEMS.map(({ value, label }) => (
            <TabsTrigger key={value} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <p className="text-sm text-muted-foreground">{system.steps}</p>
      <Command text={command} />
      {computer && status ? (
        <div role="status" className="flex items-center gap-2 text-sm">
          {status.kind === "ready" ? (
            <IconCircleCheck size={16} className="shrink-0 text-success" />
          ) : status.kind === "failed" ? null : (
            <Spinner size="sm" />
          )}
          <span className={status.kind === "failed" ? "text-destructive" : undefined}>
            {status.kind === "unlinked" ? status.label : `${computer.name}: ${status.label}`}
          </span>
        </div>
      ) : null}
      <DialogFooter>
        <Button size="sm" variant="outline" onClick={() => copyCommand(command)}>
          <IconCopy size={14} className="mr-1.5" />
          Copy
        </Button>
        <Button size="sm" onClick={onClose}>
          Done
        </Button>
      </DialogFooter>
    </>
  );
}

function copyCommand(command: string) {
  void navigator.clipboard.writeText(command).then(
    () => toast.success("Command copied"),
    () => toast.error("Couldn't copy"),
  );
}

function Command({ text }: { text: string }) {
  return (
    <pre className="max-h-48 min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable] rounded-control bg-surface-secondary p-3 font-mono text-xs break-all whitespace-pre-wrap">
      {text}
    </pre>
  );
}

function UninstallCommand({ command }: { command: string }) {
  return (
    <div className="flex items-start gap-1">
      <Command text={command} />
      <Button
        size="icon-sm"
        variant="ghost"
        className="max-sm:size-10"
        aria-label="Copy command"
        onClick={() => copyCommand(command)}
      >
        <IconCopy size={14} />
      </Button>
    </div>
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
