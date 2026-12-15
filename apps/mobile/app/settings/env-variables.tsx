import { api, type Id } from "@eva/backend";
import { ENV_VAR_MODE_LABELS, ENV_VAR_SCOPE_DESCRIPTIONS, envVarMode, groupEnvVars, nextSandboxScope, type EnvVarRow } from "@eva/shared/envVars";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconUsers, IconVariable } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsField, SettingsSection } from "@vvedantb/native-ui/layout";
import {
  CenteredSpinner,
  ConfirmDialog,
  Input,
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Textarea,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { RepoPicker, useRepoParam } from "@/ui/RepoPicker";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { useScheme } from "@/ui/theme";

type Scope = "repo" | "team";

type EnvVarApi = {
  vars: EnvVarRow[] | undefined;
  upsert: (key: string, value: string, sandboxExclude: boolean, seedOnly: boolean) => Promise<unknown>;
  reveal: (key: string) => Promise<string | null>;
  remove: (key: string) => Promise<unknown>;
  setMode: (key: string, sandboxExclude: boolean, seedOnly: boolean) => Promise<unknown>;
};

/**
 * An app's Settings → Environment Variables, as the web page: Repo and Team
 * tabs; the variables in the web's three groups (in sandboxes, snapshot
 * builds only, excluded from sandbox; `groupEnvVars`), each value hidden.
 * A tap on a variable reveals and edits its value, moves it to the next mode
 * (as the web toggle) or deletes it; Add variable and Add seed variable add
 * one to their group. The web's provider slot cards and bulk import are not
 * here; slot variables show in their group.
 */
export default function EnvVariablesSettingsScreen() {
  const { repos, repo, setRepo } = useRepoParam();
  const [scope, setScope] = useState<Scope>("repo");
  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Environment Variables" fallbackHref="/settings" />
      {repos === undefined ? (
        <CenteredSpinner label="Loading apps" />
      ) : !repo ? (
        <SettingsEmptyState icon={IconVariable} title="No repos" />
      ) : (
        <ScreenContainer>
          <View className="gap-6">
            <RepoPicker repos={repos} value={repo} onChange={setRepo} />
            <SegmentedTabs
              value={scope}
              options={[
                { value: "repo", label: "Repo" },
                { value: "team", label: "Team" },
              ]}
              onChange={setScope}
            />
            {scope === "repo" ? <RepoEnvVars key={repo._id} repoId={repo._id} /> : <TeamEnvVars key={repo._id} teamId={repo.teamId} />}
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}

function RepoEnvVars({ repoId }: { repoId: Id<"githubRepos"> }) {
  const vars = useQuery(api.repoEnvVars.list, { repoId });
  const upsert = useAction(api.repoEnvVarsActions.upsertVar);
  const reveal = useAction(api.repoEnvVarsActions.revealValue);
  const remove = useMutation(api.repoEnvVars.removeVar);
  const setMode = useMutation(api.repoEnvVars.toggleSandboxExclude);
  return (
    <EnvVarList
      description={ENV_VAR_SCOPE_DESCRIPTIONS.repo}
      api={{
        vars,
        upsert: (key, value, sandboxExclude, seedOnly) => upsert({ repoId, key, value, sandboxExclude, seedOnly }),
        reveal: (key) => reveal({ repoId, key }),
        remove: (key) => remove({ repoId, key }),
        setMode: (key, sandboxExclude, seedOnly) => setMode({ repoId, key, sandboxExclude, seedOnly }),
      }}
    />
  );
}

function TeamEnvVars({ teamId }: { teamId: Id<"teams"> | undefined }) {
  const team = useQuery(api.teams.get, teamId ? { id: teamId } : "skip");
  const vars = useQuery(api.teamEnvVars.list, teamId ? { teamId } : "skip");
  const upsert = useAction(api.teamEnvVarsActions.upsertVar);
  const reveal = useAction(api.teamEnvVarsActions.revealValue);
  const remove = useMutation(api.teamEnvVars.removeVar);
  const setMode = useMutation(api.teamEnvVars.toggleSandboxExclude);
  const muted = EVA_THEME[useScheme()].mutedForeground;
  if (!teamId || team === null) {
    return (
      <SettingsEmptyState
        icon={IconUsers}
        title="No team configured"
        description="This repository is not part of any team yet, so there are no team variables to inherit."
      />
    );
  }
  if (team === undefined) return <CenteredSpinner label="Loading team" />;
  return (
    <View className="gap-4">
      <Text className="font-instrument-sans text-xs" style={{ color: muted }}>
        {`Team: ${team.displayName ?? team.name}`}
      </Text>
      <EnvVarList
        description={ENV_VAR_SCOPE_DESCRIPTIONS.team}
        api={{
          vars,
          upsert: (key, value, sandboxExclude, seedOnly) => upsert({ teamId, key, value, sandboxExclude, seedOnly }),
          reveal: (key) => reveal({ teamId, key }),
          remove: (key) => remove({ teamId, key }),
          setMode: (key, sandboxExclude, seedOnly) => setMode({ teamId, key, sandboxExclude, seedOnly }),
        }}
      />
    </View>
  );
}

function EnvVarList({ description, api: env }: { description: string; api: EnvVarApi }) {
  const theme = EVA_THEME[useScheme()];
  const muted = theme.mutedForeground;
  const [editing, setEditing] = useState<EnvVarRow | null>(null);
  const [adding, setAdding] = useState<"sandbox" | "seed" | null>(null);
  if (env.vars === undefined) return <CenteredSpinner label="Loading variables" />;
  const groups = groupEnvVars(env.vars);
  const rows = (list: EnvVarRow[], empty: string) =>
    list.length === 0 ? (
      <Text className="font-instrument-sans px-4 py-3 text-sm" style={{ color: muted }}>
        {empty}
      </Text>
    ) : (
      list.map((row) => (
        <Pressable
          key={row.key}
          accessibilityRole="button"
          accessibilityLabel={`${row.key}, ${ENV_VAR_MODE_LABELS[envVarMode(row)]}`}
          onPress={() => setEditing(row)}
          className="min-h-14 justify-center px-4 py-2 active:opacity-70"
        >
          <Text numberOfLines={1} className="font-mono text-sm" style={{ color: theme.foreground }}>
            {row.key}
          </Text>
          <Text className="font-mono text-xs" style={{ color: muted }}>
            ••••••••
          </Text>
        </Pressable>
      ))
    );
  return (
    <View className="gap-6">
      <Text className="font-instrument-sans text-sm" style={{ color: muted }}>
        {description}
      </Text>
      <SettingsSection
        title="Sandbox variables"
        action={
          <Button size="sm" fullWidth={false} onPress={() => setAdding("sandbox")}>
            Add variable
          </Button>
        }
        bodyVariant="list"
      >
        {rows(groups.sandbox, "No sandbox variables")}
      </SettingsSection>
      <SettingsSection
        title="Snapshot builds only"
        description="Given to snapshot seed runs only — never injected into a session sandbox. Reference them in seed commands as $NAME."
        action={
          <Button size="sm" variant="outline" fullWidth={false} onPress={() => setAdding("seed")}>
            Add Seed Variable
          </Button>
        }
        bodyVariant="list"
      >
        {rows(groups.seed, "No seed variables")}
      </SettingsSection>
      {groups.excluded.length > 0 ? (
        <SettingsSection
          title="Excluded from Sandbox"
          description="Held for the platform only — these are never injected into a sandbox."
          bodyVariant="list"
        >
          {rows(groups.excluded, "")}
        </SettingsSection>
      ) : null}
      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent>{editing ? <EditEnvVar key={editing.key} row={editing} env={env} onDone={() => setEditing(null)} /> : null}</SheetContent>
      </Sheet>
      <Sheet open={adding !== null} onOpenChange={(open) => !open && setAdding(null)}>
        <SheetContent>{adding ? <AddEnvVar key={adding} seed={adding === "seed"} env={env} onDone={() => setAdding(null)} /> : null}</SheetContent>
      </Sheet>
    </View>
  );
}

function EditEnvVar({ row, env, onDone }: { row: EnvVarRow; env: EnvVarApi; onDone: () => void }) {
  const destructive = EVA_THEME[useScheme()].destructive;
  const [value, setValue] = useState<string | null>(null);
  const [phase, setPhase] = useState<"editing" | "revealing" | "saving" | "moving" | "confirmDelete" | "deleting">("editing");
  const busy = phase !== "editing";
  const mode = envVarMode(row);
  const next = nextSandboxScope(row);
  const nextMode = envVarMode({ ...row, ...next });

  const revealValue = () => {
    if (busy) return;
    setPhase("revealing");
    env.reveal(row.key).then(
      (revealed) => {
        setValue(revealed ?? "");
        setPhase("editing");
      },
      () => {
        toast.error("Couldn't reveal value", { id: "env-reveal" });
        setPhase("editing");
      },
    );
  };
  const save = () => {
    if (busy || value === null) return;
    setPhase("saving");
    env.upsert(row.key, value, row.sandboxExclude, row.seedOnly ?? false).then(
      () => {
        toast.success("Variable saved", { id: "env-save" });
        onDone();
      },
      () => {
        toast.error("Couldn't save variable", { id: "env-save" });
        setPhase("editing");
      },
    );
  };
  const moveToNextMode = () => {
    if (busy) return;
    setPhase("moving");
    env.setMode(row.key, next.sandboxExclude, next.seedOnly).then(onDone, () => {
      setPhase("editing");
      toast.error("Couldn't update sandbox setting", { id: "env-mode" });
    });
  };

  return (
    <>
      <SheetHeader>
        <SheetTitle>{row.key}</SheetTitle>
      </SheetHeader>
      <SheetBody contentContainerClassName="gap-4">
        <SettingsField label="Value">
          {value === null ? (
            <Button variant="outline" disabled={busy} loading={phase === "revealing"} onPress={revealValue}>
              Reveal value
            </Button>
          ) : (
            <Textarea
              accessibilityLabel={`${row.key} value`}
              placeholder="Enter new value"
              autoCapitalize="none"
              autoCorrect={false}
              value={value}
              editable={!busy} onChangeText={setValue}
              className="min-h-20 font-mono text-xs"
            />
          )}
        </SettingsField>
        <SettingsField label={ENV_VAR_MODE_LABELS[mode]}>
          <Button variant="outline" disabled={busy} loading={phase === "moving"} onPress={moveToNextMode}>
            {`Move to ${ENV_VAR_MODE_LABELS[nextMode].toLowerCase()}`}
          </Button>
        </SettingsField>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setPhase("confirmDelete")} className="min-h-11 justify-center self-start active:opacity-70">
          <Text className="font-instrument-sans-medium text-sm" style={{ color: destructive, fontWeight: "500" }}>
            Delete variable
          </Text>
        </Pressable>
      </SheetBody>
      <SheetFooter>
        <Button variant="outline" disabled={busy} onPress={onDone}>
          Cancel
        </Button>
        <Button loading={phase === "saving"} disabled={value === null || busy} onPress={save}>
          Save
        </Button>
      </SheetFooter>
      <ConfirmDialog
        open={phase === "confirmDelete" || phase === "deleting"}
        onOpenChange={(open) => {
          if (!open) setPhase((current) => current === "confirmDelete" ? "editing" : current);
        }}
        title="Delete Variable"
        description={`Are you sure you want to delete ${row.key}? This cannot be undone.`}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (phase !== "confirmDelete") return;
          setPhase("deleting");
          await env.remove(row.key).then(
            () => {
              toast.success("Variable deleted", { id: "env-delete" });
              onDone();
            },
            () => {
              setPhase("editing");
              toast.error("Couldn't delete variable", { id: "env-delete" });
            },
          );
        }}
      />
    </>
  );
}

function AddEnvVar({ seed, env, onDone }: { seed: boolean; env: EnvVarApi; onDone: () => void }) {
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const add = () => {
    if (key.trim() === "") return;
    setSaving(true);
    env.upsert(key.trim(), value, seed, seed).then(
      () => {
        toast.success("Variable added", { id: "env-add" });
        onDone();
      },
      () => {
        toast.error("Couldn't add variable", { id: "env-add" });
        setSaving(false);
      },
    );
  };
  return (
    <>
      <SheetHeader>
        <SheetTitle>{seed ? "Add Seed Variable" : "Add variable"}</SheetTitle>
      </SheetHeader>
      <SheetBody contentContainerClassName="gap-4">
        <SettingsField label="Key">
          <Input
            accessibilityLabel="Key"
            placeholder="e.g. API_KEY"
            autoCapitalize="characters"
            autoCorrect={false}
            value={key}
            onChangeText={setKey}
            className="font-mono text-xs"
          />
        </SettingsField>
        <SettingsField label="Value">
          <Textarea
            accessibilityLabel="Value"
            placeholder="Enter value"
            autoCapitalize="none"
            autoCorrect={false}
            value={value}
            onChangeText={setValue}
            className="min-h-20 font-mono text-xs"
          />
        </SettingsField>
      </SheetBody>
      <SheetFooter>
        <Button variant="outline" disabled={saving} onPress={onDone}>
          Cancel
        </Button>
        <Button loading={saving} disabled={key.trim() === "" || saving} onPress={add}>
          Add
        </Button>
      </SheetFooter>
    </>
  );
}
