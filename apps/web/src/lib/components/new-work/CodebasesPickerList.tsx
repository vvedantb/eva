import { useState } from "react";
import {
  cn,
  Button,
  Checkbox,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Separator,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vvedantb/ui";
import { IconCheck, IconDeviceLaptop, IconDots, IconLink } from "@vvedantb/ui/icons";
import { RepoLogo } from "@/lib/components/RepoLogo";
import { repoDisplayLabel } from "@/lib/utils/repoGrouping";
import { repoTileColor } from "@/lib/utils/repoTileColor";
import {
  codebaseNameCollides,
  type CodebaseGroup,
  type CodebaseRepoRow,
} from "@eva/shared/codebases";
import type { ComputerApp } from "@eva/shared/computerApps";

function RowIdentity({
  logoUrl,
  seed,
  label,
}: {
  logoUrl: string | null | undefined;
  seed: string;
  label: string;
}) {
  const tile = repoTileColor(seed);
  return (
    <>
      <RepoLogo
        logoUrl={logoUrl}
        size={20}
        fallback={
          <span
            className={cn(
              "flex size-5 shrink-0 items-center justify-center rounded text-3xs font-medium",
              tile.bg,
              tile.text,
            )}
          >
            {label.charAt(0).toUpperCase()}
          </span>
        }
      />
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </>
  );
}

export function OwnGroupRow({
  group,
  active,
  onPick,
  onRename,
  onDelete,
}: {
  group: CodebaseGroup;
  active: boolean;
  onPick: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(group.name);

  if (renaming) {
    return (
      <form
        className="flex items-center gap-1.5 px-1 py-1"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = draftName.trim();
          if (trimmed) onRename(trimmed);
          setRenaming(false);
        }}
      >
        <Input
          autoFocus
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          onBlur={() => setRenaming(false)}
          className="h-7 text-xs"
        />
      </form>
    );
  }

  return (
    <div
      className={cn(
        "group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm",
        active ? "bg-surface-secondary" : "hover:bg-surface-secondary/60",
      )}
    >
      <button
        type="button"
        onClick={onPick}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        <span className="truncate font-medium">{group.name}</span>
        <span className="truncate text-xs text-muted-foreground">
          {group.linkedRepos.length + 1} repos
        </span>
        {active ? (
          <IconCheck size={14} className="ml-auto shrink-0 text-primary" />
        ) : null}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon-xs"
            variant="ghost"
            className="opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100"
            aria-label={`${group.name} options`}
          >
            <IconDots size={14} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={() => {
              setDraftName(group.name);
              setRenaming(true);
            }}
          >
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={onDelete}
            className="text-destructive focus:text-destructive"
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function ForeignGroupRow({
  group,
  onPick,
}: {
  group: CodebaseGroup;
  onPick: () => void;
}) {
  if (!group.primaryRepo) return null;
  const primary = group.primaryRepo;
  return (
    <button
      type="button"
      onClick={onPick}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-secondary/60"
    >
      <RowIdentity
        logoUrl={primary.logoUrl}
        seed={`${primary.owner}/${primary.name}`}
        label={group.name}
      />
      <IconLink size={13} className="shrink-0 text-muted-foreground" />
      <span className="shrink-0 truncate text-xs text-muted-foreground">
        {repoDisplayLabel(primary)}
      </span>
    </button>
  );
}

export function AppRow({
  repo,
  primary,
  selected,
  active,
  linkable,
  isSelected,
  onToggle,
  onSwitch,
}: {
  repo: CodebaseRepoRow;
  primary: { name: string };
  selected: readonly { name: string }[];
  active: boolean;
  linkable: boolean;
  isSelected: boolean;
  onToggle: () => void;
  onSwitch: () => void;
}) {
  const label = repoDisplayLabel(repo);
  const collides =
    linkable && !isSelected && codebaseNameCollides(repo, primary, selected);

  const checkbox = linkable ? (
    <Checkbox
      checked={isSelected}
      disabled={collides}
      onCheckedChange={onToggle}
      aria-label={`Also clone ${label} in this session`}
      className={collides ? "cursor-not-allowed opacity-45" : undefined}
    />
  ) : null;

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-md pr-2 text-sm",
        active || isSelected ? "bg-surface-secondary" : "hover:bg-surface-secondary/60",
      )}
    >
      <button
        type="button"
        onClick={onSwitch}
        className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left"
      >
        <RowIdentity
          logoUrl={repo.logoUrl}
          seed={`${repo.owner}/${repo.name}/${label}`}
          label={label}
        />
        {active ? (
          <IconCheck size={14} className="shrink-0 text-primary" />
        ) : null}
      </button>
      {collides ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <div>{checkbox}</div>
          </TooltipTrigger>
          <TooltipContent>
            Repository name "{repo.name}" collides with an already-selected
            codebase
          </TooltipContent>
        </Tooltip>
      ) : (
        checkbox
      )}
    </div>
  );
}

export function ComputerAppRow({
  computer,
  active,
  onPick,
}: {
  computer: ComputerApp;
  active: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={computer.blocked !== null}
      className={cn(
        "flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm disabled:opacity-45",
        active
          ? "bg-surface-secondary"
          : "enabled:hover:bg-surface-secondary/60",
      )}
    >
      <IconDeviceLaptop size={20} className="shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{computer.name}</span>
      {computer.blocked === null ? null : (
        <span className="truncate text-xs text-muted-foreground">
          {computer.blocked}
        </span>
      )}
      {active ? (
        <IconCheck size={14} className="shrink-0 text-primary" />
      ) : null}
    </button>
  );
}

export function PickerSectionLabel({ children }: { children: string }) {
  return (
    <div className="px-2 pb-1 pt-2 text-2xs font-medium text-muted-foreground/80">
      {children}
    </div>
  );
}

export function PickerSeparator() {
  return <Separator className="my-2" />;
}
