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
  Textarea,
  skipConfirmTitle,
  useRequestConfirm,
} from "@vvedantb/ui";
import type { EnvVar } from "@/lib/components/EnvVarsTable";
import type { EnvVarSlotEntry } from "@/lib/components/_utils/envVarSlotTypes";
import { useEnvReveal } from "@/lib/components/_utils/useEnvReveal";
import { EnvValueControls } from "@/lib/components/EnvValueControls";
import {
  ConfigureCard,
  ConfigureDialog,
  ConfigureRow,
} from "@/lib/components/ui/ConfigureList";
import { catchMutationError } from "@/lib/utils/mutationToast";

interface EnvVarProviderSlotsProps {
  entries: ReadonlyArray<EnvVarSlotEntry>;
  defaultSandboxExclude?: boolean;
  vars: EnvVar[] | undefined;
  onUpsert?: (
    key: string,
    value: string,
    sandboxExclude: boolean,
  ) => Promise<void>;
  onReveal?: (key: string) => Promise<string | null>;
  onRemove?: (key: string) => Promise<void>;
  readOnly?: boolean;
  removeDialogDescription?: string;
}

/**
 * Rows for known env vars (coding agents, infrastructure). A row opens a modal
 * to paste, reveal, copy, replace or remove the value. Each slot writes to the
 * same free-form store as the custom variables via the shared
 * onUpsert/onReveal/onRemove callbacks — no extra backend surface.
 */
export function EnvVarProviderSlots({
  entries,
  defaultSandboxExclude = false,
  vars,
  onUpsert,
  onReveal,
  onRemove,
  readOnly = false,
  removeDialogDescription = "The agent it enables will stop working until you paste it again.",
}: EnvVarProviderSlotsProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleteKey, setDeleteKey] = useState<string | null>(null);
  const reveal = useEnvReveal(onReveal);
  const { request: requestConfirm } = useRequestConfirm();

  const matchOf = (entry: EnvVarSlotEntry): EnvVar | undefined =>
    vars?.find((v) => entry.matchKeys.includes(v.key));

  const confirmDelete = async (key: string | null = deleteKey) => {
    if (!key || !onRemove) return;
    try {
      await catchMutationError(
        onRemove(key),
        "Couldn't delete variable",
        "env-var-delete",
      );
    } catch {
      return;
    }
    reveal.hide(key);
    setDeleteKey((current) => (current === key ? null : current));
    setOpenId((current) =>
      entries.find((entry) => entry.id === current)?.matchKeys.includes(key)
        ? null
        : current,
    );
  };

  const openEntry = entries.find((entry) => entry.id === openId);
  return (
    <>
      <ConfigureCard>
        {entries.map((entry) => {
          const Logo = entry.Logo;
          const configured = matchOf(entry) !== undefined;
          return (
            <ConfigureRow
              key={entry.id}
              logo={<Logo size={24} className="shrink-0" />}
              title={entry.label}
              status={configured ? "Set" : "Not set"}
              tone={configured ? "success" : "muted"}
              configurable={configured}
              onOpen={() => setOpenId(entry.id)}
            />
          );
        })}
      </ConfigureCard>

      {openEntry ? (
        <SlotDialog
          key={openEntry.id}
          entry={openEntry}
          matched={matchOf(openEntry)}
          sandboxExclude={openEntry.sandboxExclude ?? defaultSandboxExclude}
          reveal={reveal}
          readOnly={readOnly}
          onUpsert={onUpsert}
          onClose={() => setOpenId(null)}
          onRemove={(key, event) =>
            requestConfirm(
              () => setDeleteKey(key),
              () => {
                void confirmDelete(key);
              },
              event,
            )
          }
        />
      ) : null}

      <Dialog
        open={deleteKey !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteKey(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Variable</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Remove{" "}
            <span className="font-mono font-medium text-foreground">
              {deleteKey}
            </span>
            ? {removeDialogDescription}
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteKey(null)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => void confirmDelete()}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function SlotDialog({
  entry,
  matched,
  sandboxExclude,
  reveal,
  readOnly,
  onUpsert,
  onClose,
  onRemove,
}: {
  entry: EnvVarSlotEntry;
  matched: EnvVar | undefined;
  sandboxExclude: boolean;
  reveal: ReturnType<typeof useEnvReveal>;
  readOnly: boolean;
  onUpsert: EnvVarProviderSlotsProps["onUpsert"];
  onClose: () => void;
  onRemove: (key: string, event: React.MouseEvent) => void;
}) {
  const [value, setValue] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [saving, setSaving] = useState(false);
  const Logo = entry.Logo;
  const showInput = !readOnly && (matched === undefined || replacing);

  const save = async () => {
    if (saving || !value.trim() || !onUpsert) return;
    const key = matched?.key ?? entry.primaryKey;
    const exclude = sandboxExclude ? true : (matched?.sandboxExclude ?? false);
    setSaving(true);
    try {
      await catchMutationError(
        onUpsert(key, value, exclude),
        "Couldn't save variable",
        "env-var-save",
      );
      if (matched) reveal.hide(matched.key);
      setValue("");
      setReplacing(false);
    } catch {
      setSaving(false);
      return;
    }
    setSaving(false);
  };

  return (
    <ConfigureDialog
      open
      onClose={onClose}
      logo={<Logo size={20} className="shrink-0" />}
      title={entry.label}
      status={matched ? "Set" : "Not set"}
      tone={matched ? "success" : "muted"}
    >
      <p className="text-sm text-muted-foreground">{entry.hint}</p>
      {matched ? (
        <div className="space-y-1.5">
          <p className="font-mono text-xs text-muted-foreground">
            {matched.key}
          </p>
          <EnvValueControls envKey={matched.key} reveal={reveal} />
        </div>
      ) : null}
      {showInput ? (
        <div className="space-y-2">
          {entry.multiline ? (
            <Textarea
              value={value}
              readOnly={saving}
              onChange={(e) => setValue(e.target.value)}
              placeholder={entry.placeholder}
              className="h-20 font-mono text-xs"
            />
          ) : (
            <Input
              type="password"
              value={value}
              readOnly={saving}
              onChange={(e) => setValue(e.target.value)}
              placeholder={entry.placeholder}
              className="font-mono text-xs"
              onKeyDown={(e) => {
                if (e.key === "Enter") void save();
              }}
            />
          )}
          <div className="flex justify-end gap-2">
            {replacing ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setReplacing(false);
                  setValue("");
                }}
              >
                Cancel
              </Button>
            ) : null}
            <Button
              size="sm"
              onClick={() => void save()}
              disabled={!value.trim() || saving}
            >
              {saving ? <Spinner size="sm" /> : "Save"}
            </Button>
          </div>
        </div>
      ) : null}
      {matched && !readOnly && !replacing ? (
        <div className="flex justify-end gap-2">
          <Button
            variant="destructive"
            size="sm"
            title={skipConfirmTitle("Remove")}
            onClick={(event) => onRemove(matched.key, event)}
          >
            Remove
          </Button>
          <Button size="sm" onClick={() => setReplacing(true)}>
            Replace
          </Button>
        </div>
      ) : null}
    </ConfigureDialog>
  );
}
