import { api, type Id } from "@eva/backend";
import {
  codebaseNameCollides,
  isCodebaseLinked,
  pickableCodebaseRepos,
  toggleLinkedCodebase,
  type CodebaseGroup,
  type CodebaseRepoRow,
} from "@eva/shared/codebases";
import { useComputerApps } from "@eva/shared/computerApps";
import { COMPUTER_COPY } from "@eva/shared/computers";
import { repoDisplayLabel } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconBrandGithub, IconDeviceLaptop, IconStack2, IconX } from "@vvedantb/native-ui/icons";
import { Button } from "@vvedantb/native-ui/button";
import { ConfirmDialog, Input, MenuDivider, SectionLabel, SheetRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { FooterSheet } from "@/chat/ComposerFooter";
import { RepoLogo } from "@/ui/RepoLogo";
import { repoName } from "@/ui/RepoPicker";
import { SwitchRow } from "@/ui/SwitchRow";
import { useScheme } from "@/ui/theme";

export function useCodebases(repos: readonly CodebaseRepoRow[] | undefined) {
  const groups = useQuery(api.repoGroups.listMine, {}) ?? [];
  const [linkedRepoIds, setLinkedRepoIds] = useState<Id<"githubRepos">[]>([]);
  const [repoGroupId, setRepoGroupId] = useState<Id<"repoGroups"> | null>(null);
  const [installDependencies, setInstallDependencies] = useState(true);
  const linkedRepos = linkedRepoIds.flatMap((id) => (repos ?? []).filter((repo) => repo._id === id));
  const savedGroupId = groups.some((group) => group._id === repoGroupId) ? repoGroupId : null;
  return {
    groups,
    linkedRepos,
    linkedRepoIds: linkedRepos.map((repo) => repo._id),
    repoGroupId: savedGroupId,
    installDependencies,
    toggle: (repo: CodebaseRepoRow) => {
      setLinkedRepoIds(toggleLinkedCodebase(repo, linkedRepos));
      setRepoGroupId(null);
    },
    applyGroup: (group: CodebaseGroup) => {
      setLinkedRepoIds(group.linkedRepoIds);
      setRepoGroupId(group._id);
      setInstallDependencies(group.installDependencies !== false);
    },
    bindToGroup: (id: Id<"repoGroups">) => setRepoGroupId(id),
    setInstallDependencies,
    clear: () => {
      setLinkedRepoIds([]);
      setRepoGroupId(null);
    },
    startArgs: () =>
      linkedRepos.length > 0
        ? {
            linkedRepoIds: linkedRepos.map((repo) => repo._id),
            repoGroupId: savedGroupId ?? undefined,
            installDependencies,
          }
        : {},
  };
}

export type Codebases = ReturnType<typeof useCodebases>;

export function CodebasesSheet({
  open,
  onOpenChange,
  repos,
  primary,
  onPickPrimary,
  codebases,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  repos: readonly CodebaseRepoRow[];
  primary: CodebaseRepoRow | undefined;
  onPickPrimary: (repoId: Id<"githubRepos">) => void;
  codebases: Codebases;
}) {
  const [groupName, setGroupName] = useState("");
  const [isSavingGroup, setIsSavingGroup] = useState(false);
  const [deleting, setDeleting] = useState<CodebaseGroup | null>(null);
  const [renaming, setRenaming] = useState<{ id: CodebaseGroup["_id"]; name: string } | null>(null);
  const createGroup = useMutation(api.repoGroups.create);
  const updateGroup = useMutation(api.repoGroups.update);
  const removeGroup = useMutation(api.repoGroups.remove);
  const ownGroups = primary ? codebases.groups.filter((group) => group.primaryRepoId === primary._id) : [];
  const foreignGroups = primary ? codebases.groups.filter((group) => group.primaryRepoId !== primary._id) : [];
  const linkable = primary && primary.computerId === undefined ? pickableCodebaseRepos(repos, primary) : [];
  const computers = useComputerApps();

  const saveGroup = () => {
    const name = groupName.trim();
    if (!primary || !name || isSavingGroup || codebases.linkedRepoIds.length === 0) return;
    setIsSavingGroup(true);
    createGroup({
      name,
      primaryRepoId: primary._id,
      linkedRepoIds: codebases.linkedRepoIds,
      installDependencies: codebases.installDependencies,
    }).then(
      (id) => {
        setIsSavingGroup(false);
        setGroupName("");
        codebases.bindToGroup(id);
      },
      () => {
        setIsSavingGroup(false);
        toast.error("Couldn't save codebase group", { id: "repo-group-create" });
      },
    );
  };

  const saveRename = () => {
    const name = renaming?.name.trim();
    if (!renaming || !name) return;
    updateGroup({ id: renaming.id, name }).then(
      () => setRenaming((current) => (current === renaming ? null : current)),
      () => toast.error("Couldn't rename codebase group", { id: "repo-group-rename" }),
    );
  };

  return (
    <FooterSheet open={open} onOpenChange={onOpenChange} title="Repo">
      {ownGroups.length > 0 || foreignGroups.length > 0 ? (
        <>
          <SectionLabel className="px-4 pb-1 pt-2">Saved groups</SectionLabel>
          {ownGroups.map((group) => (
            <SheetRow
              key={group._id}
              icon={IconStack2}
              title={group.name}
              detail={`${group.linkedRepos.length + 1} repos`}
              active={codebases.repoGroupId === group._id}
              onPress={() => {
                codebases.applyGroup(group);
                onOpenChange(false);
              }}
            />
          ))}
          {foreignGroups.map((group) =>
            group.primaryRepo ? (
              <SheetRow
                key={group._id}
                icon={IconStack2}
                title={group.name}
                detail={repoDisplayLabel(group.primaryRepo)}
                onPress={() => {
                  onPickPrimary(group.primaryRepoId);
                  codebases.applyGroup(group);
                  onOpenChange(false);
                }}
              />
            ) : null,
          )}
          {ownGroups.map((group) =>
            group._id !== codebases.repoGroupId ? null : renaming?.id === group._id ? (
              <View key={group._id} className="flex-row items-center gap-2 px-4 pb-2">
                <View className="min-w-0 flex-1">
                  <Input
                    value={renaming.name}
                    onChangeText={(name) => setRenaming({ id: group._id, name })}
                    accessibilityLabel="Group name"
                    onSubmitEditing={saveRename}
                    returnKeyType="done"
                    autoFocus
                  />
                </View>
                <Button size="sm" variant="ghost" fullWidth={false} onPress={() => setRenaming(null)}>
                  Cancel
                </Button>
                <Button size="sm" fullWidth={false} disabled={!renaming.name.trim()} onPress={saveRename}>
                  Save
                </Button>
              </View>
            ) : (
              <View key={group._id} className="flex-row px-4 pb-2">
                <Button size="sm" variant="ghost" fullWidth={false} onPress={() => setRenaming({ id: group._id, name: group.name })}>
                  Rename group
                </Button>
                <Button size="sm" variant="ghost" fullWidth={false} onPress={() => setDeleting(group)}>
                  Delete group
                </Button>
              </View>
            ),
          )}
          <MenuDivider />
        </>
      ) : null}
      <SectionLabel className="px-4 pb-1 pt-2">Apps</SectionLabel>
      {repos.map((repo) => (
        <SheetRow
          key={repo._id}
          icon={IconBrandGithub}
          leading={repo.logoUrl ? <RepoLogo logoUrl={repo.logoUrl} size={22} /> : undefined}
          title={repoName(repo)}
          active={repo._id === primary?._id}
          onPress={() => {
            onPickPrimary(repo._id);
            onOpenChange(false);
          }}
        />
      ))}
      {computers.length > 0 ? (
        <>
          <MenuDivider />
          <SectionLabel className="px-4 pb-1 pt-2">{COMPUTER_COPY.pickerSection}</SectionLabel>
          {computers.map((computer) => (
            <SheetRow
              key={computer.repoId}
              icon={IconDeviceLaptop}
              title={computer.name}
              detail={computer.blocked ?? undefined}
              active={computer.repoId === primary?._id}
              disabled={computer.blocked !== null}
              onPress={() => {
                onPickPrimary(computer.repoId);
                onOpenChange(false);
              }}
            />
          ))}
        </>
      ) : null}
      {linkable.length > 0 ? (
        <>
          <MenuDivider />
          <SectionLabel className="px-4 pb-1 pt-2">Also clone</SectionLabel>
          {linkable.map((repo) => {
            const linked = isCodebaseLinked(repo, codebases.linkedRepos);
            const collides = primary !== undefined && !linked && codebaseNameCollides(repo, primary, codebases.linkedRepos);
            return (
              <SheetRow
                key={repo._id}
                icon={IconBrandGithub}
                leading={repo.logoUrl ? <RepoLogo logoUrl={repo.logoUrl} size={22} /> : undefined}
                title={repoName(repo)}
                detail={collides ? `Repository name "${repo.name}" collides with an already-selected codebase` : undefined}
                active={linked}
                multiple
                disabled={collides}
                onPress={() => codebases.toggle(repo)}
              />
            );
          })}
        </>
      ) : null}
      {codebases.linkedRepoIds.length > 0 ? (
        <>
          <MenuDivider />
          <SwitchRow title="Install dependencies" checked={codebases.installDependencies} onCheckedChange={codebases.setInstallDependencies} />
          {codebases.repoGroupId === null ? (
            <View className="flex-row items-center gap-2 px-4 pb-2">
              <View className="flex-1">
                <Input value={groupName} editable={!isSavingGroup} onChangeText={setGroupName} placeholder="Save as group…" onSubmitEditing={saveGroup} returnKeyType="done" />
              </View>
              <Button size="sm" variant="secondary" fullWidth={false} disabled={!groupName.trim() || isSavingGroup} onPress={saveGroup}>
                Save
              </Button>
            </View>
          ) : null}
        </>
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => {
          if (!next) setDeleting(null);
        }}
        title={`Delete ${deleting?.name ?? "group"}?`}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={() => {
          if (!deleting) return;
          const id = deleting._id;
          removeGroup({ id }).catch(() => toast.error("Couldn't delete codebase group", { id: "repo-group-delete" }));
          if (codebases.repoGroupId === id) codebases.clear();
          setDeleting(null);
        }}
      />
    </FooterSheet>
  );
}

export function LinkedCodebaseChips({ codebases }: { codebases: Codebases }) {
  const theme = EVA_THEME[useScheme()];
  if (codebases.linkedRepos.length === 0) return null;
  return (
    <View className="flex-row flex-wrap justify-center gap-1.5">
      {codebases.linkedRepos.map((repo) => (
        <View key={repo._id} className="max-w-40 flex-row items-center gap-1 rounded-full py-0.5 pl-1 pr-0.5" style={{ backgroundColor: theme.secondary }}>
          <RepoLogo logoUrl={repo.logoUrl} size={16} fallback={<IconBrandGithub size={16} color={theme.mutedForeground} />} />
          <Text numberOfLines={1} className="font-instrument-sans shrink text-sm" style={{ color: theme.foreground }}>
            {repoName(repo)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${repoName(repo)}`}
            onPress={() => codebases.toggle(repo)}
            hitSlop={10}
            className="h-6 w-6 items-center justify-center rounded-full active:opacity-70"
          >
            <IconX size={12} color={theme.mutedForeground} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}
