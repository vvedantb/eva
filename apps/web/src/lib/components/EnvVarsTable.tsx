import { useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  Spinner,
  Textarea,
} from "@vvedantb/ui";
import { IconClipboard, IconPlus } from "@tabler/icons-react";
import { groupEnvVars } from "@eva/shared/envVars";
import { EnvVarProviderSlots } from "@/lib/components/EnvVarProviderSlots";
import { EnvVarRows } from "@/lib/components/EnvVarRows";
import { AddEnvVarDialog } from "@/lib/components/AddEnvVarDialog";
import { ConfigureSection } from "@/lib/components/ui/ConfigureList";
import { parseEnvVars } from "./_utils/parseEnvVars";
import {
  KNOWN_ENV_VARS,
  CONNECTOR_ENV_VARS,
  INFRA_ENV_VARS,
  CONVEX_ENV_VARS,
  SLOT_ENV_VAR_KEYS,
  filterSlotsForScope,
  type EnvVarScope,
} from "./_utils/knownEnvVars";
import { withMutationToast } from "@/lib/utils/mutationToast";

export interface EnvVar {
  key: string;
  value: string;
  sandboxExclude: boolean;
  seedOnly?: boolean;
}


interface EnvVarsTableProps {
  vars: EnvVar[] | undefined;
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
  description: string;
  scope?: EnvVarScope;
  readOnly?: boolean;
}

export function EnvVarsTable({
  vars,
  onUpsert,
  onReveal,
  onRemove,
  onToggleSandboxExclude,
  description,
  scope = "repo",
  readOnly = false,
}: EnvVarsTableProps) {
  const [addingTo, setAddingTo] = useState<"sandbox" | "seed" | null>(null);
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);

  const handleBulkImport = async () => {
    if (!onUpsert) return;
    const parsed = parseEnvVars(bulkText);
    if (parsed.length === 0) return;
    setBulkSaving(true);
    const successMessage = `Imported ${parsed.length} variable${parsed.length !== 1 ? "s" : ""}`;
    try {
      await withMutationToast(
        Promise.all(
          parsed.map(({ key, value }) =>
            onUpsert(key, value, false),
          ),
        ),
        successMessage,
        "Couldn't import variables",
        "env-var-bulk-import",
      );
      setShowBulkPaste(false);
      setBulkText("");
    } catch {
    }
    setBulkSaving(false);
  };

  const parsedPreview = parseEnvVars(bulkText);
  const agentSlots = filterSlotsForScope(KNOWN_ENV_VARS, scope);
  const connectorSlots = filterSlotsForScope(CONNECTOR_ENV_VARS, scope);
  const infraSlots = filterSlotsForScope(INFRA_ENV_VARS, scope);
  const convexSlots = filterSlotsForScope(CONVEX_ENV_VARS, scope);
  const freeformVars = vars?.filter((v) => !SLOT_ENV_VAR_KEYS.has(v.key));
  const {
    sandbox: sandboxVars,
    seed: seedOnlyVars,
    excluded: excludedVars,
  } = groupEnvVars(freeformVars ?? []);
  const canAddSeedVars =
    !readOnly && onUpsert !== undefined && onToggleSandboxExclude !== undefined;

  const customRows = (rows: ReadonlyArray<EnvVar>, emptyLabel?: string) => (
    <EnvVarRows
      vars={rows}
      emptyLabel={emptyLabel}
      onUpsert={onUpsert}
      onReveal={onReveal}
      onRemove={onRemove}
      onToggleSandboxExclude={onToggleSandboxExclude}
      readOnly={readOnly}
    />
  );

  const freeformActions = readOnly ? undefined : (
    <div className="flex shrink-0 items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={() => setShowBulkPaste(true)}
      >
        <IconClipboard size={14} />
        Paste
      </Button>
      <Button size="sm" onClick={() => setAddingTo("sandbox")}>
        <IconPlus size={14} />
        Add Variable
      </Button>
    </div>
  );

  return (
    <div className="space-y-8">
      <p className="text-xs leading-relaxed text-muted-foreground">
        {description}
      </p>
      {vars !== undefined && (
        <>
          <ConfigureSection title="Coding agents">
            <EnvVarProviderSlots
              entries={agentSlots}
              vars={vars}
              onUpsert={onUpsert}
              onReveal={onReveal}
              onRemove={onRemove}
              readOnly={readOnly}
            />
          </ConfigureSection>
          <ConfigureSection title="Connections">
            <EnvVarProviderSlots
              entries={connectorSlots}
              vars={vars}
              onUpsert={onUpsert}
              onReveal={onReveal}
              onRemove={onRemove}
              readOnly={readOnly}
              removeDialogDescription="Agents fall back to this key until a team owner connects Linear on the team's Connections tab."
            />
          </ConfigureSection>
          <ConfigureSection title="Infrastructure">
            <EnvVarProviderSlots
              entries={infraSlots}
              defaultSandboxExclude
              vars={vars}
              onUpsert={onUpsert}
              onReveal={onReveal}
              onRemove={onRemove}
              readOnly={readOnly}
              removeDialogDescription="Sandbox provisioning may fail until you paste it again."
            />
          </ConfigureSection>
          <ConfigureSection title="Convex">
            <EnvVarProviderSlots
              entries={convexSlots}
              vars={vars}
              onUpsert={onUpsert}
              onReveal={onReveal}
              onRemove={onRemove}
              readOnly={readOnly}
              removeDialogDescription="The sandboxed app may lose access to its Convex backend until you paste it again."
            />
          </ConfigureSection>
        </>
      )}
      {vars === undefined ? (
        <div className="flex items-center justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : (
        <>
          <ConfigureSection title="Sandbox variables" action={freeformActions}>
            {customRows(sandboxVars, "No sandbox variables")}
          </ConfigureSection>

          {(seedOnlyVars.length > 0 || canAddSeedVars) && (
            <ConfigureSection
              title="Snapshot builds only"
              action={
                canAddSeedVars ? (
                  <Button size="sm" onClick={() => setAddingTo("seed")}>
                    <IconPlus size={14} />
                    Add Seed Variable
                  </Button>
                ) : undefined
              }
            >
              {customRows(seedOnlyVars, "No seed variables")}
            </ConfigureSection>
          )}

          {excludedVars.length > 0 && (
            <ConfigureSection title="Excluded from Sandbox">
              {customRows(excludedVars)}
            </ConfigureSection>
          )}
        </>
      )}

      <AddEnvVarDialog
        target={addingTo}
        onClose={() => setAddingTo(null)}
        onUpsert={onUpsert}
        onBulkPaste={(text) => {
          setBulkText(text);
          setShowBulkPaste(true);
        }}
      />

      <Dialog
        open={showBulkPaste}
        onOpenChange={(open) => {
          if (!open && !bulkSaving) {
            setShowBulkPaste(false);
            setBulkText("");
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Paste Environment Variables</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Paste your variables in{" "}
              <span className="font-mono">KEY=VALUE</span> format, one per line.
              Lines starting with <span className="font-mono">#</span> are
              ignored.
            </p>
            <Textarea
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={"API_KEY=abc123\nDATABASE_URL=postgres://..."}
              className="h-40 font-mono text-xs"
              autoFocus
            />
            {parsedPreview.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {parsedPreview.length} variable
                {parsedPreview.length !== 1 ? "s" : ""} detected
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              disabled={bulkSaving}
              onClick={() => {
                setShowBulkPaste(false);
                setBulkText("");
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleBulkImport}
              disabled={parsedPreview.length === 0 || bulkSaving}
            >
              {bulkSaving && <Spinner size="sm" className="mr-1.5" />}
              Import{" "}
              {parsedPreview.length > 0
                ? `${parsedPreview.length} Variable${parsedPreview.length !== 1 ? "s" : ""}`
                : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
