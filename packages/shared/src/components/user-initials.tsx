import { api, PERSONALISATION_PRESETS } from "@eva/backend";
import type { Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  Spinner,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  cn,
} from "@vvedantb/ui";
import { useQuery } from "convex-helpers/react/cache/hooks";
import type { ReactNode } from "react";
import { CHAT_AVATAR_SIZE } from "../chatAvatar";
import { compactRelativeTime } from "../utils/dates";
import { userInitials, type UserInitialsFields } from "./userInitials";

const ONLINE_THRESHOLD_MS = 120_000;

type UserFields = UserInitialsFields & { lastSeenAt?: number | null };

type AvatarSize = "sm" | "md" | "lg" | "xl" | "chat";

const AVATAR_SIZE_CLASS: Record<AvatarSize, string> = {
  sm: "size-5 text-[10px]",
  md: "size-7 text-[11px]",
  lg: "size-9 text-[13px]",
  xl: "size-14 text-lg",
  chat: "text-[11px]",
};

/**
 * The one person avatar on web: a round `bg-accent-soft` disc with the
 * initials in `text-accent-soft-foreground`, semibold. No photo, no per-user colour.
 */
export function InitialsAvatar({
  initials,
  size = "sm",
  className,
}: {
  initials: string;
  size?: AvatarSize;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 select-none items-center justify-center rounded-full bg-accent-soft font-medium leading-none text-accent-soft-foreground",
        AVATAR_SIZE_CLASS[size],
        className,
      )}
      style={
        size === "chat"
          ? { width: CHAT_AVATAR_SIZE, height: CHAT_AVATAR_SIZE }
          : undefined
      }
    >
      {initials}
    </span>
  );
}

const USER_ID_PATTERN = /^[a-z0-9_]{16,40}$/;

function isUsersTableId(id: string): id is Id<"users"> {
  return USER_ID_PATTERN.test(id);
}

function getUserName(user: UserFields): string {
  return (
    `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() ||
    user.fullName ||
    ""
  );
}

export function UserInitials({
  userId,
  user: preloadedUser,
  hideLastSeen,
  size,
  disableProfileCard,
}: {
  userId?: Id<"users">;
  user?: UserFields;
  hideLastSeen?: boolean;
  size?: AvatarSize;
  disableProfileCard?: boolean;
}) {
  const fetchedUser = useQuery(
    api.users.get,
    !preloadedUser && userId ? { id: userId } : "skip",
  );
  const user = preloadedUser ?? fetchedUser;
  if (!user) return null;

  const name = getUserName(user);
  const online = !!user.lastSeenAt && Date.now() - user.lastSeenAt < 120_000;
  const presenceSuffix = online
    ? " · Online"
    : user.lastSeenAt
      ? ` · Active ${compactRelativeTime(user.lastSeenAt)}`
      : "";
  const tooltip = (
    <>
      <span data-pii>{name}</span>
      {presenceSuffix}
    </>
  );
  const dotSize =
    size === "xl"
      ? "h-4 w-4"
      : size === "lg"
        ? "h-3.5 w-3.5"
        : size === "md"
          ? "h-3 w-3"
          : "h-2 w-2";

  const avatar = (
    <div className="relative flex items-center justify-center rounded-full">
      <InitialsAvatar initials={userInitials(user)} size={size} />
      {!hideLastSeen && user.lastSeenAt && (
        <span
          className={`absolute bottom-0 left-0 ${dotSize} block rounded-full border-2 border-background ${
            online ? "bg-success" : "bg-warning"
          }`}
        />
      )}
    </div>
  );

  if (disableProfileCard) return avatar;

  if (userId) {
    return (
      <HoverCard openDelay={250} closeDelay={100}>
        <HoverCardTrigger asChild>{avatar}</HoverCardTrigger>
        <HoverCardContent
          align="start"
          side="top"
          className="w-72 border-0 bg-transparent p-0 shadow-none backdrop-blur-none"
        >
          <UserProfileHoverCardBody userId={userId} />
        </HoverCardContent>
      </HoverCard>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{avatar}</TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}

type UserProfile = NonNullable<FunctionReturnType<typeof api.users.get>>;

function getRoleLabel(role: UserProfile["role"]): string | null {
  if (role === "business") return PERSONALISATION_PRESETS.business.label;
  if (role === "dev") return PERSONALISATION_PRESETS.dev.label;
  if (role === "designer") return PERSONALISATION_PRESETS.designer.label;
  return null;
}

function getDisplayName(user: UserProfile): string {
  const fromParts = `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim();
  if (fromParts) return fromParts;
  if (user.fullName?.trim()) return user.fullName.trim();
  if (user.email?.trim()) return user.email.trim();
  return "Unknown";
}

function getPresence(lastSeenAt?: number | null): {
  label: string;
  online: boolean;
} {
  if (!lastSeenAt) {
    return { label: "Offline", online: false };
  }
  const online = Date.now() - lastSeenAt < ONLINE_THRESHOLD_MS;
  if (online) {
    return { label: "Online", online: true };
  }
  return { label: `Active ${compactRelativeTime(lastSeenAt)}`, online: false };
}

function MailIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m3.5 7 8.5 6 8.5-6" />
    </svg>
  );
}

function ProfileCardShell({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-surface bg-popover/95 text-popover-foreground smooth-shadow-ring-lg backdrop-blur-md">
      {children}
    </div>
  );
}

/**
 * Profile card: an ambient aurora header (reusing the app shell's --ambient
 * glows), an avatar lifted onto it, then name, role and contact/presence meta.
 * Rendered inside a `HoverCardContent` by both `UserInitials` and the @mention
 * chip so the two surfaces stay identical.
 */
export function UserProfileHoverCardBody({ userId }: { userId: string }) {
  const user = useQuery(
    api.users.get,
    isUsersTableId(userId) ? { id: userId } : "skip",
  );

  if (user === undefined) {
    return (
      <ProfileCardShell>
        <div className="flex items-center justify-center py-10">
          <Spinner size="sm" />
        </div>
      </ProfileCardShell>
    );
  }

  if (user === null) {
    return (
      <ProfileCardShell>
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">
          User not found
        </p>
      </ProfileCardShell>
    );
  }

  const name = getDisplayName(user);
  const roleLabel = getRoleLabel(user.role);
  const presence = getPresence(user.lastSeenAt);

  return (
    <ProfileCardShell>
      <div
        className="relative h-14"
        style={{ backgroundColor: "color-mix(in oklch, var(--ambient-1) 8%, transparent)" }}
      >
        <div
          className="pointer-events-none absolute -right-4 -top-8 size-20 rounded-full blur-2xl"
          style={{ backgroundColor: "color-mix(in oklch, var(--ambient-1) 30%, transparent)" }}
        />
        <div
          className="pointer-events-none absolute -bottom-7 -left-6 size-20 rounded-full blur-2xl"
          style={{ backgroundColor: "color-mix(in oklch, var(--ambient-2) 22%, transparent)" }}
        />
      </div>

      <div className="px-4 pb-4">
        {isUsersTableId(userId) ? (
          <div className="-mt-8 mb-3 w-fit rounded-full ring-4 ring-popover">
            <UserInitials
              userId={userId}
              user={user}
              hideLastSeen
              size="xl"
              disableProfileCard
            />
          </div>
        ) : null}

        <p
          data-pii
          className="truncate text-[15px] font-medium leading-tight text-foreground"
        >
          {name}
        </p>
        {roleLabel ? (
          <span className="mt-1.5 inline-flex items-center rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium leading-4 text-accent-soft-foreground">
            {roleLabel}
          </span>
        ) : null}

        <div className="mt-3.5 space-y-2">
          {user.email ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <MailIcon className="size-3.5 shrink-0 text-muted-foreground/60" />
              <span data-pii className="truncate">
                {user.email}
              </span>
            </div>
          ) : null}
          <div className="flex items-center gap-2 text-xs">
            <span
              className="relative flex size-3.5 shrink-0 items-center justify-center"
              aria-hidden
            >
              <span
                className={
                  "size-1.5 rounded-full " +
                  (presence.online ? "bg-success" : "bg-muted-foreground/40")
                }
              />
            </span>
            <span
              className={
                presence.online ? "text-foreground" : "text-muted-foreground"
              }
            >
              {presence.label}
            </span>
          </div>
        </div>
      </div>
    </ProfileCardShell>
  );
}
