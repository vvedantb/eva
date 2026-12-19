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
import {
  AVATAR_TEXT_EMBOSS,
  avatarTone,
  avatarToneStyle,
  NEUTRAL_AVATAR_TONE,
  PRESENCE_DOT_COLOR,
  presenceOf,
  type AvatarTone,
  type Presence,
} from "../avatarTone";
import {
  userDisplayName,
  userInitials,
  type UserInitialsFields,
} from "./userInitials";

type UserFields = UserInitialsFields & { lastSeenAt?: number | null };

type AvatarSize = "sm" | "md" | "lg" | "xl" | "chat";

const AVATAR_SIZE_CLASS: Record<AvatarSize, string> = {
  sm: "size-5 text-[9px]",
  md: "size-7 text-[11px]",
  lg: "size-9 text-[13px]",
  xl: "size-14 text-lg",
  chat: "text-[10px]",
};

const TEXT_SHADOW = `0 ${AVATAR_TEXT_EMBOSS.offsetY}px 0 ${AVATAR_TEXT_EMBOSS.color}`;

export function AvatarDisc({
  tone,
  size,
  className,
  children,
}: {
  tone: AvatarTone;
  size: AvatarSize;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-medium leading-none",
        AVATAR_SIZE_CLASS[size],
        className,
      )}
      style={{
        ...avatarToneStyle(tone),
        textShadow: TEXT_SHADOW,
        ...(size === "chat"
          ? { width: CHAT_AVATAR_SIZE, height: CHAT_AVATAR_SIZE }
          : undefined),
      }}
    >
      {children}
    </span>
  );
}

/** Tinted, glossy initials disc; no user shows a neutral person glyph. */
export function InitialsAvatar({
  user,
  size = "sm",
  className,
}: {
  user: UserInitialsFields | undefined;
  size?: AvatarSize;
  className?: string;
}) {
  if (!user) {
    return (
      <AvatarDisc tone={NEUTRAL_AVATAR_TONE} size={size} className={className}>
        <PersonGlyph />
      </AvatarDisc>
    );
  }
  const initials = userInitials(user);
  return (
    <AvatarDisc
      tone={avatarTone(userDisplayName(user) || (user.email ?? ""))}
      size={size}
      className={className}
    >
      {size === "sm" ? Array.from(initials)[0] : initials}
    </AvatarDisc>
  );
}

/** Neutral "+N" disc that ends a facepile. */
export function OverflowAvatar({
  count,
  size = "sm",
  className,
}: {
  count: number;
  size?: AvatarSize;
  className?: string;
}) {
  return (
    <AvatarDisc tone={NEUTRAL_AVATAR_TONE} size={size} className={className}>
      +{count}
    </AvatarDisc>
  );
}

function PersonGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" fill="currentColor">
      <circle cx="12" cy="9.75" r="4.1" fill="rgb(255 255 255 / 0.55)" />
      <circle cx="12" cy="9.4" r="4.1" />
      <ellipse cx="12" cy="24.5" rx="8" ry="8.5" />
    </svg>
  );
}

const USER_ID_PATTERN = /^[a-z0-9_]{16,40}$/;

function isUsersTableId(id: string): id is Id<"users"> {
  return USER_ID_PATTERN.test(id);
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

  const name = userDisplayName(user);
  const presence = presenceOf(user.lastSeenAt, Date.now());
  const tooltip = (
    <>
      <span data-pii>{name}</span>
      {presence.kind === "offline" ? "" : ` · ${presenceLabel(presence)}`}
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
    <div className="relative flex w-fit shrink-0 items-center justify-center rounded-full">
      <InitialsAvatar user={user} size={size} />
      {!hideLastSeen && (
        <span
          className={cn(
            "absolute bottom-0 right-0 block rounded-full border-2 border-background",
            dotSize,
          )}
          style={{ backgroundColor: PRESENCE_DOT_COLOR[presence.kind] }}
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

function presenceLabel(presence: Presence): string {
  if (presence.kind === "online") return "Online";
  if (presence.kind === "away") {
    return `Active ${compactRelativeTime(presence.lastSeenAt)}`;
  }
  return "Offline";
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
  const presence = presenceOf(user.lastSeenAt, Date.now());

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
                className="size-1.5 rounded-full"
                style={{ backgroundColor: PRESENCE_DOT_COLOR[presence.kind] }}
              />
            </span>
            <span
              className={
                presence.kind === "online"
                  ? "text-foreground"
                  : "text-muted-foreground"
              }
            >
              {presenceLabel(presence)}
            </span>
          </div>
        </div>
      </div>
    </ProfileCardShell>
  );
}
