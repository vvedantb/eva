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
  skipConfirmTitle,
  useRequestConfirm,
} from "@vvedantb/ui";
import { IconCamera, IconLock, IconLockOpen } from "@tabler/icons-react";
import { nextSandboxScope } from "@eva/shared/envVars";
import type { EnvVar } from "@/lib/components/EnvVarsTable";
import { useEnvReveal } from "@/lib/components/_utils/useEnvReveal";
import { EnvValueControls } from "@/lib/components/EnvValueControls";
import {
  ConfigureCard,
  ConfigureDialog,
  ConfigureRow,
} from "@/lib/components/ui/ConfigureList";
import { catchMutationError } from "@/lib/utils/mutationToast";

interface EnvVarRowsProps {
  vars: ReadonlyArray<EnvVar>;
  emptyLabel?: string;
  onUpsert?: (
    key: string,
    value: string,
    sandboxExclude: boolean,
    seedOnly?: boolean,
  ) => Promise<void>;
  onReveal?: (key: string) => Promise<string | null>;
  onRemove?: (key: string) => Promise<void>;
  onToggleSandboxExclude?: (
    key: string,
    sandboxExclude: boolean,
    seedOnly: boolean,
  ) => Promise<void>;
  readOnly: boolean;
}

/**
 * Custom variables as rows: key in mono, the masked value under it. A row opens
 * a modal to reveal, copy, replace, change sandbox scope or delete the value.
 */
export function EnvVarRows({
  vars,
  emptyLabel,
  onUpsert,
  onReveal,
  onRemove,
  onToggleSandboxExclude,
  readOnly,
}: EnvVarRowsProps) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [deleteKey, setDeleteKey] = useState<string | null>(null);
  const reveal = useEnvReveal(onReveal);
  const { request: requestConfirm } = useRequestConfirm();

  const confirmDelete = async (key: string | null = deleteKey) => {
    if (!key || !onRemove) return;
    try {
      await catchMutationError(
        onRemove(key),
        "Couldn't delete variable",
        "env-var-delete",
      );
      reveal.hide(key);
      setDeleteKey((current) => (current === key ? null : current));
      setOpenKey((current) => (current === key ? null : current));
    } catch {
      return;
    }
  };

  const openVar = vars.find((v) => v.key === openKey);
  return (
    <>
      {vars.length === 0 && emptyLabel ? (
        <ConfigureCard>
          <p className="px-3 py-4 text-center text-sm text-muted-foreground">
            {emptyLabel}
          </p>
        </ConfigureCard>
      ) : (
        <ConfigureCard>
          {vars.map((v) => (
            <ConfigureRow
              key={v.key}
              title={v.key}
              mono
              status={v.value}
              tone="muted"
              configurable
              onOpen={() => setOpenKey(v.key)}
            />
          ))}
        </ConfigureCard>
      )}

      {openVar ? (
        <VarDialog
          key={openVar.key}
          envVar={openVar}
          reveal={reveal}
          readOnly={readOnly}
          onUpsert={onUpsert}
          onToggleSandboxExclude={onToggleSandboxExclude}
          onClose={() => setOpenKey(null)}
          onDelete={(event) =>
            requestConfirm(
              () => setDeleteKey(openVar.key),
              () => {
                void confirmDelete(openVar.key);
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
            <DialogTitle>Delete Variable</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete{" "}
            <span className="font-mono font-medium text-foreground">
              {deleteKey}
            </span>
            ? This cannot be undone.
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
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function VarDialog({
  envVar,
  reveal,
  readOnly,
  onUpsert,
  onToggleSandboxExclude,
  onClose,
  onDelete,
}: {
  envVar: EnvVar;
  reveal: ReturnType<typeof useEnvReveal>;
  readOnly: boolean;
  onUpsert: EnvVarRowsProps["onUpsert"];
  onToggleSandboxExclude: EnvVarRowsProps["onToggleSandboxExclude"];
  onClose: () => void;
  onDelete: (event: React.MouseEvent) => void;
}) {
  const [editValue, setEditValue] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving || !editValue.trim() || !onUpsert) return;
    setSaving(true);
    try {
      await catchMutationError(
        onUpsert(envVar.key, editValue, envVar.sandboxExclude),
        "Couldn't save variable",
        "env-var-save",
      );
      setEditValue("");
      reveal.hide(envVar.key);
    } catch {
      setSaving(false);
      return;
    }
    setSaving(false);
  };

  const scopeLabel = envVar.seedOnly
    ? "Snapshot builds only"
    : envVar.sandboxExclude
      ? "Excluded from sandbox"
      : "Included in sandbox";
  const ScopeIcon = envVar.seedOnly
    ? IconCamera
    : envVar.sandboxExclude
      ? IconLock
      : IconLockOpen;

  return (
    <ConfigureDialog
      open
      onClose={onClose}
      title={envVar.key}
      mono
      status={scopeLabel}
      tone="muted"
    >
      <EnvValueControls
        envKey={envVar.key}
        maskedValue={envVar.value}
        reveal={reveal}
      />
      {!readOnly ? (
        <div className="space-y-2">
          <Input
            value={editValue}
            readOnly={saving}
            onChange={(e) => setEditValue(e.target.value)}
            placeholder="Enter new value"
            className="font-mono text-xs"
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {onToggleSandboxExclude ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const next = nextSandboxScope(envVar);
                  void catchMutationError(
                    onToggleSandboxExclude(
                      envVar.key,
                      next.sandboxExclude,
                      next.seedOnly,
                    ),
                    "Couldn't update sandbox setting",
                    "env-var-sandbox-exclude",
                  );
                }}
                title="Cycle sandbox scope: included, snapshot builds only, excluded"
              >
                <ScopeIcon size={14} />
                {scopeLabel}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button
                variant="destructive"
                size="sm"
                title={skipConfirmTitle("Delete")}
                onClick={onDelete}
              >
                Delete
              </Button>
              <Button
                size="sm"
                onClick={() => void save()}
                disabled={!editValue.trim() || saving}
              >
                {saving ? <Spinner size="sm" /> : "Save"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </ConfigureDialog>
  );
}
