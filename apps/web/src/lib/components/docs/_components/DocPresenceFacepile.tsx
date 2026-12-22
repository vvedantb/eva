import usePresence from "@convex-dev/presence/react";
import { api } from "@eva/backend";
import { useQuery } from "convex-helpers/react/cache/hooks";
import type { Id } from "@eva/backend";
import type { UserInitialsFields } from "@eva/shared";
import { UserAvatar, UserAvatarOverflow, tokenTransition } from "@vvedantb/ui";
import { AnimatePresence, m } from "motion/react";

export function DocPresenceFacepile({ docId }: { docId: Id<"docs"> }) {
  const currentUserId = useQuery(api.auth.me);
  const presenceStates = usePresence(
    api.presence,
    `doc:${docId}`,
    currentUserId ?? "",
  );

  const users = useQuery(api.users.listAll);

  if (!currentUserId) return null;

  const others = (presenceStates ?? []).filter(
    (p) => p.userId !== currentUserId && p.online,
  );

  return (
    <div className="flex min-w-6 items-center justify-end">
      <AnimatePresence>
        {others.length === 0 ? null : (
          <m.div
            key="facepile"
            className="flex items-center -space-x-1.5"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.85 }}
            transition={tokenTransition.fast}
          >
            {others.slice(0, 5).map((p) => (
              <PresentUser
                key={p.userId}
                name={p.name}
                user={users?.find((user) => user._id === p.userId)}
              />
            ))}
            {others.length > 5 && (
              <UserAvatarOverflow
                count={others.length - 5}
                size={28}
                className="border-2 border-background"
              />
            )}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function PresentUser({
  name,
  user,
}: {
  name?: string;
  user: UserInitialsFields | undefined;
}) {
  return (
    <span title={name ?? "User"} className="flex">
      <UserAvatar
        user={user ?? (name ? { fullName: name } : undefined)}
        size={28}
        className="border-2 border-background"
      />
    </span>
  );
}
