import { DONE_LABELS, prStateLabel, type PrState } from "@eva/shared";
import type { Id } from "@eva/backend";
import {
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@vvedantb/ui";
import { IconArchive, IconArrowBackUp } from "@tabler/icons-react";
import { DynamicLink } from "@/lib/components/DynamicLink";
import { RepoLogo } from "@/lib/components/RepoLogo";
import {
  sessionHrefForRow,
  sessionRowMatchesPath,
  type RepoPathParts,
} from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";
import { useMarkSessionDone } from "@/lib/components/sidebar/useMarkSessionDone";

interface ArchivedMenuSession {
  _id: Id<"sessions">;
  numId?: number;
  title: string;
  archived?: boolean;
  prState?: PrState;
  updatedAt?: number;
  _creationTime: number;
  linkedFrom?: RepoPathParts;
}

export interface ArchivedMenuGroup {
  repo: RepoWithLogo;
  sessions: ArchivedMenuSession[];
}

interface SessionTabsArchivedMenuProps {
  groups: ArchivedMenuGroup[];
  pathname: string;
}

/**
 * Done button: sessions marked done plus PR merged/closed fold-ins. Reopen
 * only applies to sessions marked done.
 */
export function SessionTabsArchivedMenu({
  groups,
  pathname,
}: SessionTabsArchivedMenuProps) {
  const { reopen } = useMarkSessionDone();
  const nonEmpty = groups.filter((g) => g.sessions.length > 0);
  const total = nonEmpty.reduce((sum, g) => sum + g.sessions.length, 0);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title="Done sessions"
          aria-label="Done sessions"
          className="flex h-full shrink-0 items-center gap-2 border-l border-border px-3.5 text-xs text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground"
        >
          <IconArchive size={14} />
          <span className="tabular-nums">{total}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="max-h-80 w-56 overflow-y-auto"
      >
        {nonEmpty.length === 0 ? (
          <p className="px-2 py-3 text-center text-xs text-muted-foreground">
            No done sessions
          </p>
        ) : (
          nonEmpty.map((group) => {
            const label = repoDisplayLabel(group.repo);
            return (
              <DropdownMenuSub key={group.repo._id}>
                <DropdownMenuSubTrigger>
                  <RepoLogo
                    logoUrl={group.repo.logoUrl}
                    size={16}
                    fallback={
                      <span className="flex size-4 shrink-0 items-center justify-center rounded-sm bg-surface-secondary text-[9px] font-semibold text-muted-foreground">
                        {label.charAt(0).toUpperCase()}
                      </span>
                    }
                  />
                  <span className="truncate">{label}</span>
                  <span className="tabular-nums text-3xs text-muted-foreground">
                    {group.sessions.length}
                  </span>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="max-h-72 w-72 overflow-y-auto">
                  {group.sessions.map((session) => {
                    const href = sessionHrefForRow(group.repo, session);
                    const isSelected = sessionRowMatchesPath(
                      group.repo,
                      session,
                      pathname,
                    );
                    const canReopen = session.archived === true;
                    const subtitle =
                      session.prState === "merged" ||
                      session.prState === "closed"
                        ? prStateLabel(session.prState)
                        : "Done";
                    return (
                      <div
                        key={session._id}
                        className="flex items-center gap-0.5 pr-1"
                      >
                        <DropdownMenuItem asChild className="min-w-0 flex-1">
                          <DynamicLink
                            to={href}
                            className={cn(
                              "cursor-pointer",
                              isSelected && "bg-accent-soft",
                            )}
                          >
                            <span className="min-w-0 flex-1 truncate">
                              {session.title}
                            </span>
                            <span className="shrink-0 text-3xs text-muted-foreground">
                              {subtitle}
                            </span>
                          </DynamicLink>
                        </DropdownMenuItem>
                        {canReopen ? (
                          <button
                            type="button"
                            title={DONE_LABELS.reopen}
                            aria-label={`${DONE_LABELS.reopen} ${session.title}`}
                            className="flex size-7 max-sm:size-10 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-surface-secondary hover:text-foreground"
                            onClick={() => {
                              void reopen(session._id);
                            }}
                          >
                            <IconArrowBackUp size={14} />
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            );
          })
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
