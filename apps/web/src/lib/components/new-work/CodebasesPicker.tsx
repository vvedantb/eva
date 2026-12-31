import { useState } from "react";
import { useQueryStates } from "nuqs";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import {
  cn,
  Button,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Switch,
} from "@vvedantb/ui";
import { IconBrandGithub, IconChevronDown, IconX } from "@vvedantb/ui/icons";
import { RepoLogo } from "@/lib/components/RepoLogo";
import { useRepo } from "@/lib/contexts/RepoContext";
import { repoDisplayLabel } from "@/lib/utils/repoGrouping";
import { repoTileColor } from "@/lib/utils/repoTileColor";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { QUICK_TASK_OPTION_BADGE_CLASS } from "@/lib/components/quick-tasks/_utils/optionBadge";
import {
  linkedRepoIdsParser,
  repoGroupIdParser,
  installDependenciesParser,
} from "@/lib/search-params";
import {
  AppRow,
  ComputerAppRow,
  ForeignGroupRow,
  OwnGroupRow,
  PickerSectionLabel,
  PickerSeparator,
} from "./CodebasesPickerList";
import {
  isCodebaseLinked,
  pickableCodebaseRepos,
  resolveRepoGroupId,
  resolveRepoIds,
  toggleLinkedCodebase,
  type CodebaseGroup,
  type CodebaseRepoRow,
} from "@eva/shared/codebases";
import { useComputerApps } from "@eva/shared/computerApps";
import { COMPUTER_COPY } from "@eva/shared/computers";

export function useCodebasesSelection() {
  const [params, setParams] = useQueryStates({
    linked: linkedRepoIdsParser,
    group: repoGroupIdParser,
    deps: installDependenciesParser,
  });
  const repos = useQuery(api.githubRepos.list, {}) ?? [];
  const groups = useQuery(api.repoGroups.listMine, {}) ?? [];

  const linkedRepoIds = resolveRepoIds(repos, params.linked);
  const repoGroupId = resolveRepoGroupId(groups, params.group);
  const linkedRepos = linkedRepoIds
    .map((id) => repos.find((repo) => repo._id === id))
    .filter((repo): repo is (typeof repos)[number] => repo !== undefined);

  return {
    repos,
    groups,
    linkedRepoIds,
    linkedRepos,
    repoGroupId,
    installDependencies: params.deps !== "0",
    setLinkedRepoIds: (ids: Id<"githubRepos">[]) => {
      void setParams({ linked: ids, group: "" });
    },
    applyGroup: (group: CodebaseGroup) => {
      void setParams({
        linked: group.linkedRepoIds.map(String),
        group: String(group._id),
        deps: group.installDependencies === false ? "0" : "1",
      });
    },
    setInstallDependencies: (value: boolean) => {
      void setParams({ deps: value ? "1" : "0" });
    },
    bindToGroup: (id: Id<"repoGroups">) => {
      void setParams({ group: String(id) });
    },
    clear: () => {
      void setParams({ linked: [], group: "" });
    },
  };
}

function LinkedRepoChip({
  repo,
  onRemove,
}: {
  repo: {
    owner: string;
    name: string;
    rootDirectory?: string;
    label?: string;
    logoUrl?: string | null;
  };
  onRemove: () => void;
}) {
  const label = repoDisplayLabel(repo);
  const tile = repoTileColor(`${repo.owner}/${repo.name}/${label}`);
  return (
    <span className="inline-flex min-w-0 max-w-40 items-center gap-1 rounded-full bg-surface-secondary py-0.5 pl-1 pr-1.5 text-sm text-foreground">
      <RepoLogo
        logoUrl={repo.logoUrl}
        size={16}
        fallback={
          <span
            className={cn(
              "flex size-4 shrink-0 items-center justify-center rounded-full text-[9px] font-medium",
              tile.bg,
              tile.text,
            )}
          >
            {label.charAt(0).toUpperCase()}
          </span>
        }
      />
      <span className="truncate">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label}`}
        className="shrink-0 rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
      >
        <IconX size={11} />
      </button>
    </span>
  );
}

export function CodebasesPicker({
  onSwitchRepo,
}: {
  onSwitchRepo: (repoId: Id<"githubRepos">) => void;
}) {
  const { repo: primary } = useRepo();
  const [open, setOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [isSavingGroup, setIsSavingGroup] = useState(false);
  const codebases = useCodebasesSelection();
  const computers = useComputerApps();
  const logoUrl = useQuery(api.githubRepos.getLogoUrl, { repoId: primary._id });
  const createGroup = useMutation(api.repoGroups.create);
  const updateGroup = useMutation(api.repoGroups.update);
  const removeGroup = useMutation(api.repoGroups.remove);

  const ownGroups = codebases.groups.filter(
    (group) => group.primaryRepoId === primary._id,
  );
  const foreignGroups = codebases.groups.filter(
    (group) => group.primaryRepoId !== primary._id,
  );
  const linkableIds = new Set(
    primary.computerId === undefined
      ? pickableCodebaseRepos(codebases.repos, primary).map((repo) => repo._id)
      : [],
  );

  const isLinked = (repo: CodebaseRepoRow) =>
    isCodebaseLinked(repo, codebases.linkedRepos);

  const toggleRepo = (repo: CodebaseRepoRow) => {
    codebases.setLinkedRepoIds(
      toggleLinkedCodebase(repo, codebases.linkedRepos),
    );
  };

  const handleSaveGroup = async () => {
    const name = groupName.trim();
    if (!name || isSavingGroup || codebases.linkedRepoIds.length === 0) return;
    setIsSavingGroup(true);
    try {
      const id = await catchMutationError(
        createGroup({
          name,
          primaryRepoId: primary._id,
          linkedRepoIds: codebases.linkedRepoIds,
          installDependencies: codebases.installDependencies,
        }),
        "Couldn't save codebase group",
        "repo-group-create",
      );
      setGroupName("");
      codebases.bindToGroup(id);
    } catch {
    }
    setIsSavingGroup(false);
  };

  return (
    <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className={QUICK_TASK_OPTION_BADGE_CLASS}>
            <RepoLogo
              logoUrl={logoUrl}
              computerId={primary.computerId}
              size={14}
              fallback={
                <IconBrandGithub
                  size={14}
                  className="shrink-0 text-muted-foreground"
                />
              }
            />
            <span className="truncate text-foreground">
              {repoDisplayLabel(primary)}
            </span>
            <IconChevronDown size={12} className="shrink-0" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 p-2">
          <div
            className="max-h-80 overflow-y-auto overflow-x-hidden"
            onWheel={(e) => e.stopPropagation()}
          >
            {ownGroups.length > 0 || foreignGroups.length > 0 ? (
              <>
                <PickerSectionLabel>Saved groups</PickerSectionLabel>
                {ownGroups.map((group) => (
                  <OwnGroupRow
                    key={group._id}
                    group={group}
                    active={codebases.repoGroupId === group._id}
                    onPick={() => {
                      codebases.applyGroup(group);
                      setOpen(false);
                    }}
                    onRename={(name) => {
                      void catchMutationError(
                        updateGroup({ id: group._id, name }),
                        "Couldn't rename codebase group",
                        "repo-group-rename",
                      );
                    }}
                    onDelete={() => {
                      void catchMutationError(
                        removeGroup({ id: group._id }),
                        "Couldn't delete codebase group",
                        "repo-group-delete",
                      );
                      if (codebases.repoGroupId === group._id) {
                        codebases.clear();
                      }
                    }}
                  />
                ))}
                {foreignGroups.map((group) => (
                  <ForeignGroupRow
                    key={group._id}
                    group={group}
                    onPick={() => {
                      onSwitchRepo(group.primaryRepoId);
                      codebases.applyGroup(group);
                      setOpen(false);
                    }}
                  />
                ))}
                <PickerSeparator />
              </>
            ) : null}

            <PickerSectionLabel>
              {linkableIds.size > 0 ? "Apps · tick to add a codebase" : "Apps"}
            </PickerSectionLabel>
            {codebases.repos.length === 0 ? (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">
                No repositories available
              </p>
            ) : (
              codebases.repos.map((candidate) => (
                <AppRow
                  key={candidate._id}
                  repo={candidate}
                  primary={primary}
                  selected={codebases.linkedRepos}
                  active={candidate._id === primary._id}
                  linkable={linkableIds.has(candidate._id)}
                  isSelected={isLinked(candidate)}
                  onToggle={() => toggleRepo(candidate)}
                  onSwitch={() => {
                    if (candidate._id !== primary._id) {
                      onSwitchRepo(candidate._id);
                    }
                    setOpen(false);
                  }}
                />
              ))
            )}
            {computers.length > 0 ? (
              <>
                <PickerSeparator />
                <PickerSectionLabel>
                  {COMPUTER_COPY.pickerSection}
                </PickerSectionLabel>
                {computers.map((computer) => (
                  <ComputerAppRow
                    key={computer.repoId}
                    computer={computer}
                    active={computer.repoId === primary._id}
                    onPick={() => {
                      if (computer.repoId !== primary._id) {
                        onSwitchRepo(computer.repoId);
                      }
                      setOpen(false);
                    }}
                  />
                ))}
              </>
            ) : null}
          </div>

          {codebases.linkedRepoIds.length > 0 ? (
            <>
              <PickerSeparator />
              <label className="flex items-center justify-between gap-2 px-2 py-1 text-sm">
                <span className="text-muted-foreground">
                  Install dependencies
                </span>
                <Switch
                  checked={codebases.installDependencies}
                  onCheckedChange={codebases.setInstallDependencies}
                />
              </label>
              {codebases.repoGroupId === null ? (
                <form
                  className="mt-1 flex items-center gap-1.5 px-2 pb-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSaveGroup();
                  }}
                >
                  <Input
                    value={groupName}
                    readOnly={isSavingGroup}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="Save as group…"
                    className="h-8 text-sm"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="secondary"
                    disabled={!groupName.trim() || isSavingGroup}
                  >
                    Save
                  </Button>
                </form>
              ) : null}
            </>
          ) : null}
        </PopoverContent>
      </Popover>
      {codebases.linkedRepos.map((repo) => (
        <LinkedRepoChip
          key={repo._id}
          repo={repo}
          onRemove={() => toggleRepo(repo)}
        />
      ))}
    </span>
  );
}
