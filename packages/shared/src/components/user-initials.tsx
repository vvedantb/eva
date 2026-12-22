import { api, PERSONALISATION_PRESETS } from "@eva/backend";
import type { Id } from "@eva/backend";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  Spinner,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  UserAvatar,
  cn,
  userAvatarTone,
} from "@vvedantb/ui";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useContext, type ReactNode } from "react";
import { CHAT_AVATAR_SIZE } from "../chatAvatar";
import { compactRelativeTime } from "../utils/dates";
import { PRESENCE_DOT_COLOR, presenceOf, type Presence } from "../userPresence";
import { userDisplayName } from "./userInitials";
import { UserCardFooterContext, type UserProfile } from "./userCardFooter";
import type { UserInitialsFields } from "./userInitialsFields";

type UserFields = UserInitialsFields & { lastSeenAt?: number | null };

type AvatarSize = "sm" | "md" | "lg" | "chat";

const AVATAR_PX: Record<AvatarSize, number> = {
  sm: 20,
  md: 28,
  lg: 36,
  chat: CHAT_AVATAR_SIZE,
};

const USER_ID_PATTERN = /^[a-z0-9_]{16,40}$/;

function isUsersTableId(id: string): id is Id<"users"> {
  return USER_ID_PATTERN.test(id);
}

export function UserInitials({
  userId,
  user: preloadedUser,
  hideLastSeen,
  size = "sm",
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
    size === "lg"
      ? "h-3.5 w-3.5"
      : size === "md"
        ? "h-3 w-3"
        : "h-2 w-2";

  const avatar = (
    <div className="relative flex w-fit shrink-0 items-center justify-center rounded-full">
      <UserAvatar user={user} size={AVATAR_PX[size]} />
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

function getRoleLabel(role: UserProfile["role"]): string | null {
  if (role === "business") return PERSONALISATION_PRESETS.business.label;
  if (role === "dev") return PERSONALISATION_PRESETS.dev.label;
  if (role === "designer") return PERSONALISATION_PRESETS.designer.label;
  return null;
}

function presenceLabel(presence: Presence): string {
  if (presence.kind === "online") return "Online";
  if (presence.kind === "away") {
    return `Active ${compactRelativeTime(presence.lastSeenAt)}`;
  }
  return "Offline";
}

function ProfileCardShell({
  washColor,
  footer,
  children,
}: {
  washColor?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className="rounded-surface bg-popover/95 p-3 text-popover-foreground smooth-shadow-ring-lg backdrop-blur-md"
      style={
        washColor
          ? {
              backgroundImage: `linear-gradient(color-mix(in oklch, ${washColor} 18%, transparent), transparent 4.5rem)`,
            }
          : undefined
      }
    >
      <div className="flex min-h-13 items-center gap-3">{children}</div>
      {footer}
    </div>
  );
}

export function UserProfileHoverCardBody({ userId }: { userId: string }) {
  const user = useQuery(
    api.users.get,
    isUsersTableId(userId) ? { id: userId } : "skip",
  );
  const renderFooter = useContext(UserCardFooterContext);

  if (user === undefined) {
    return (
      <ProfileCardShell>
        <Spinner size="sm" className="mx-auto" />
      </ProfileCardShell>
    );
  }

  if (user === null) {
    return (
      <ProfileCardShell>
        <p className="mx-auto text-sm text-muted-foreground">User not found</p>
      </ProfileCardShell>
    );
  }

  const name = userDisplayName(user);
  const email = user.email?.trim();
  const presence = presenceOf(user.lastSeenAt, Date.now());
  const details = [getRoleLabel(user.role), presenceLabel(presence)]
    .filter((detail) => detail !== null)
    .join(" · ");

  return (
    <ProfileCardShell
      washColor={userAvatarTone(user).bottom}
      footer={
        renderFooter && isUsersTableId(userId)
          ? renderFooter(userId, user)
          : null
      }
    >
      <div className="relative shrink-0">
        <UserAvatar user={user} size={40} />
        <span
          className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-popover"
          style={{ backgroundColor: PRESENCE_DOT_COLOR[presence.kind] }}
          aria-hidden
        />
      </div>
      <div className="min-w-0 flex-1">
        <p
          data-pii
          className="truncate text-sm font-medium leading-snug text-foreground"
        >
          {name || email || "Unknown"}
        </p>
        <p className="truncate text-xs text-muted-foreground">{details}</p>
        {name && email ? (
          <p
            data-pii
            title={email}
            className="truncate text-xs text-muted-foreground"
          >
            {email}
          </p>
        ) : null}
      </div>
    </ProfileCardShell>
  );
}
