import type { ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { UserInitials } from "@eva/shared/user-initials";
import { compactRelativeTime } from "@eva/shared/dates";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@vvedantb/ui";
import { IconGitBranch, IconGitFork } from "@vvedantb/ui/icons";
import { AppTag } from "@/lib/components/AppLogo";
import { MachineLine } from "@/lib/components/computers/MachineLine";
import { DynamicLink } from "@/lib/components/DynamicLink";
import { sessionHrefForRow } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { TaskStatusBadge } from "@/lib/components/tasks/TaskStatusBadge";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

function authorDisplayName(user: {
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  email?: string | null;
}): string {
  const fromParts = `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim();
  if (fromParts) return fromParts;
  if (user.fullName?.trim()) return user.fullName.trim();
  if (user.email?.trim()) return user.email.trim();
  return "Unknown";
}

function authorFirstName(user: {
  firstName?: string | null;
  fullName?: string | null;
  email?: string | null;
}): string {
  const first = user.firstName?.trim();
  if (first) return first;
  const fromFull = user.fullName?.trim().split(/\s+/)[0];
  if (fromFull) return fromFull;
  const email = user.email?.trim();
  if (email) return email.split("@")[0] ?? email;
  return "Unknown";
}

function HoverCardApp({ app }: { app: RepoWithLogo }) {
  return (
    <div className="mb-1.5">
      <AppTag repo={app} />
    </div>
  );
}

function HoverCardAuthor({ userId }: { userId: Id<"users"> }) {
  const user = useQuery(api.users.get, { id: userId });
  if (!user) {
    return (
      <UserInitials userId={userId} size="sm" hideLastSeen disableProfileCard />
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-2">
      <UserInitials
        userId={userId}
        user={user}
        size="sm"
        hideLastSeen
        disableProfileCard
      />
      <span data-pii className="truncate text-xs text-muted-foreground">
        {authorDisplayName(user)}
      </span>
    </div>
  );
}

function HoverCardDates({
  createdAt,
  updatedAt,
}: {
  createdAt: number;
  updatedAt?: number;
}) {
  return (
    <div className="flex shrink-0 flex-col items-end text-xs text-muted-foreground">
      <span>Created {compactRelativeTime(createdAt)}</span>
      {updatedAt !== undefined && updatedAt !== createdAt ? (
        <span>Updated {compactRelativeTime(updatedAt)}</span>
      ) : null}
    </div>
  );
}

export function SessionFolderAuthor({ userId }: { userId: Id<"users"> }) {
  const user = useQuery(api.users.get, { id: userId });
  return (
    <div className="flex min-w-0 items-center gap-1">
      <div className="origin-left shrink-0 scale-[0.75]">
        <UserInitials
          userId={userId}
          user={user ?? undefined}
          size="sm"
          hideLastSeen
          disableProfileCard
        />
      </div>
      {user ? (
        <span
          data-pii
          className="truncate text-3xs leading-none text-muted-foreground"
        >
          {authorFirstName(user)}
        </span>
      ) : null}
    </div>
  );
}

interface ForkLink {
  _id: Id<"sessions">;
  title: string;
  numId?: number;
  repo: { owner: string; name: string; rootDirectory?: string };
}

function ForkLinkRow({ label, link }: { label: string; link: ForkLink }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <IconGitFork size={12} className="shrink-0" />
      <span className="shrink-0">{label}</span>
      <DynamicLink
        to={sessionHrefForRow(link.repo, link)}
        className="min-w-0 truncate text-foreground/80 hover:text-foreground hover:underline"
      >
        {link.title}
      </DynamicLink>
    </div>
  );
}

function SessionForkLinks({ sessionId }: { sessionId: Id<"sessions"> }) {
  const links = useQuery(api.sessions.getForkLinks, { id: sessionId });
  if (!links || (!links.forkedFrom && links.forks.length === 0)) return null;
  return (
    <div className="mt-3 flex flex-col gap-1">
      {links.forkedFrom ? (
        <ForkLinkRow label="Forked from" link={links.forkedFrom} />
      ) : null}
      {links.forks.map((fork) => (
        <ForkLinkRow key={fork._id} label="Forked into" link={fork} />
      ))}
    </div>
  );
}

interface SessionHoverCardBodyProps {
  app: RepoWithLogo;
  title: string;
  sessionId?: Id<"sessions">;
  preview?: string | null;
  createdAt: number;
  updatedAt?: number;
  userId: Id<"users">;
  baseBranch?: string;
}

export function SessionHoverCardBody({
  app,
  title,
  sessionId,
  preview: previewProp,
  createdAt,
  updatedAt,
  userId,
  baseBranch,
}: SessionHoverCardBodyProps) {
  const fetchedPreview = useQuery(
    api.sessions.getFirstMessagePreview,
    sessionId ? { id: sessionId } : "skip",
  );
  const preview =
    sessionId !== undefined ? (fetchedPreview ?? null) : (previewProp ?? null);
  const status = useQuery(
    api.sessions.recordStatus,
    sessionId ? { id: sessionId } : "skip",
  );

  return (
    <>
      <HoverCardApp app={app} />
      <p className="text-sm font-medium text-foreground">{title}</p>
      {status ? (
        <div className="mt-2">
          <TaskStatusBadge status={status} />
        </div>
      ) : null}
      {preview ? (
        <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">
          {preview}
        </p>
      ) : null}
      {baseBranch && app.computerId === undefined ? (
        <div
          className="mt-3 flex min-w-0 items-center gap-1.5"
          title={`Base branch: ${baseBranch}`}
        >
          <IconGitBranch size={12} className="shrink-0 text-muted-foreground" />
          <span className="truncate text-xs text-muted-foreground">
            {baseBranch}
          </span>
        </div>
      ) : null}
      {sessionId ? (
        <>
          <div className="mt-1.5 empty:hidden">
            <MachineLine id={sessionId} />
          </div>
          <SessionForkLinks sessionId={sessionId} />
        </>
      ) : null}
      <div className="mt-3 flex items-center justify-between gap-2">
        <HoverCardAuthor userId={userId} />
        <HoverCardDates createdAt={createdAt} updatedAt={updatedAt} />
      </div>
    </>
  );
}

interface SidebarListHoverCardProps {
  app?: RepoWithLogo;
  title: string;
  preview?: string | null;
  createdAt: number;
  updatedAt?: number;
  userId?: Id<"users">;
  details?: ReactNode;
  children: ReactNode;
}

export function SidebarListHoverCard({
  app,
  title,
  preview,
  createdAt,
  updatedAt,
  userId,
  details,
  children,
}: SidebarListHoverCardProps) {
  return (
    <HoverCard>
      <HoverCardTrigger asChild>{children}</HoverCardTrigger>
      <HoverCardContent
        side="right"
        align="start"
        sideOffset={8}
        className="w-64 p-3"
      >
        {app ? <HoverCardApp app={app} /> : null}
        <p className="text-sm font-medium text-foreground">{title}</p>
        {preview ? (
          <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">
            {preview}
          </p>
        ) : null}
        {details ? <div className="mt-3">{details}</div> : null}
        <div className="mt-3 flex items-center justify-between gap-2">
          {userId ? <HoverCardAuthor userId={userId} /> : <span />}
          <HoverCardDates createdAt={createdAt} updatedAt={updatedAt} />
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
