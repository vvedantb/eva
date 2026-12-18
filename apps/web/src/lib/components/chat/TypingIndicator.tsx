import type { ReactNode } from "react";
import { cn, tokenTransition } from "@vvedantb/ui";
import { AnimatePresence, m } from "motion/react";
import {
  BOT_TYPER_ID,
  typingBubbleAvatars,
  typingLabelParts,
  type TypingUser,
} from "@eva/shared/typingPresence";
import { userInitials } from "@eva/shared";
import { InitialsAvatar } from "@eva/shared/user-initials";
import { CHAT_AVATAR_SIZE } from "@eva/shared/chatAvatar";
import { IconEva } from "@vvedantb/ui/brand";

function typingLabel(users: TypingUser[]): ReactNode {
  return typingLabelParts(users).map((part) =>
    "name" in part ? (
      <span key={`name:${part.name}`} data-pii>
        {part.name}
      </span>
    ) : (
      <span key={`text:${part.text}`}>{part.text}</span>
    ),
  );
}

/** Three bouncing dots: someone (a teammate, or Eva in a thread) is writing. */
export function TypingDots() {
  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="size-1 animate-bounce rounded-full bg-current"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
  );
}

/** Eva's three-dot bubble in a preview comment thread or card; screen readers hear `label`. */
export function WorkingBubble({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <span
      role="status"
      className={cn(
        "flex w-fit items-center gap-1 rounded-full bg-surface-secondary px-3 py-2.5",
        className,
      )}
    >
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          aria-hidden
          className="size-1.5 animate-pulse rounded-full bg-muted-foreground motion-reduce:animate-none"
          style={{ animationDelay: `${i * 200}ms` }}
        />
      ))}
    </span>
  );
}

const TYPING_AVATAR_STYLE = { width: CHAT_AVATAR_SIZE, height: CHAT_AVATAR_SIZE };

function TypingBubbleAvatar({ typer }: { typer: TypingUser }) {
  return typer.userId === BOT_TYPER_ID ? (
    <span
      title={typer.firstName}
      style={TYPING_AVATAR_STYLE}
      className="flex items-center justify-center rounded-full bg-surface-secondary ring-2 ring-background"
    >
      <IconEva title="Eva" size={Math.round(CHAT_AVATAR_SIZE * 0.6)} />
    </span>
  ) : (
    <span title={typer.firstName} className="flex">
      <InitialsAvatar
        initials={userInitials({ fullName: typer.firstName })}
        size="chat"
        className="ring-2 ring-background"
      />
    </span>
  );
}

/**
 * The typing bubble at the bottom of a chat, as iMessage: a grey bubble with
 * three dots that fade in turn and a two-dot tail, with the typers' avatars
 * beside it when a teammate types (`typingBubbleAvatars`). Screen readers
 * hear "Ada and Eva are typing". Renders nothing when nobody types.
 */
export function TypingBubble({
  typers,
  className,
}: {
  typers: TypingUser[];
  className?: string;
}) {
  const { shown, more } = typingBubbleAvatars(typers);
  return (
    <AnimatePresence>
      {typers.length === 0 ? null : (
        <m.div
          key="typing"
          role="status"
          className={cn("flex items-end gap-2", className)}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={tokenTransition.fast}
        >
          <span className="sr-only">{typingLabel(typers)}</span>
          {shown.length > 0 ? (
            <span aria-hidden className="flex -space-x-2 pb-1">
              {shown.map((typer) => (
                <TypingBubbleAvatar key={typer.userId} typer={typer} />
              ))}
              {more > 0 ? (
                <span
                  style={TYPING_AVATAR_STYLE}
                  className="flex items-center justify-center rounded-full bg-surface-secondary ring-2 ring-background text-[9px] font-medium text-muted-foreground tabular-nums"
                >
                  +{more}
                </span>
              ) : null}
            </span>
          ) : null}
          <span aria-hidden className="relative mb-2 ml-2">
            <span className="flex items-center gap-1 rounded-full bg-surface-secondary px-3.5 py-3">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="size-2 animate-pulse rounded-full bg-muted-foreground"
                  style={{ animationDelay: `${i * 200}ms` }}
                />
              ))}
            </span>
            <span className="absolute -bottom-1 -left-1 size-3 rounded-full bg-surface-secondary" />
            <span className="absolute -bottom-2.5 -left-2.5 size-1.5 rounded-full bg-surface-secondary" />
          </span>
        </m.div>
      )}
    </AnimatePresence>
  );
}
