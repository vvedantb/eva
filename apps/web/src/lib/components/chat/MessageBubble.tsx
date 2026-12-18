import type { ComponentProps, ReactNode } from "react";
import { IconChecklist } from "@tabler/icons-react";
import {
  cn,
  Markdown,
  Message as AIMessage,
  MessageContent,
  ProviderIcon,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vvedantb/ui";
import { CHAT_AVATAR_SIZE } from "@eva/shared/chatAvatar";
import { IconEva } from "@vvedantb/ui/brand";
import type { ViewedMessageSender } from "@eva/shared";
import { EVA_TEAMMATE_NAME, isPlainTextReply } from "@eva/shared/evaReply";
import { CHAT_MARKDOWN_COMPONENTS } from "./ChatMarkdownLink";
import { EvaSenderRow, SenderRow, SenderTime } from "./EvaSenderRow";

/** Eva's and Ave's tinted reply bubble (`bubbleChat` chats). */
const AVATAR_SLOT_STYLE = { width: CHAT_AVATAR_SIZE, height: CHAT_AVATAR_SIZE };

export const TINTED_BUBBLE_CLASS =
  "rounded-surface bg-surface-secondary py-2 group-[.is-assistant]:px-3";

/** Every user-side bubble: padding and text colour. */
export const USER_BUBBLE_CLASS =
  "group px-3 py-2 text-foreground group-[.is-user]:text-foreground";

/** Your own message's bubble, on the right. */
export const OWN_BUBBLE_CLASS =
  "rounded-surface bg-primary/10 group-[.is-user]:bg-primary/10";

/** A teammate's bubble, on the left; its corners come from `sideBubbleRadius`. */
export const SIDE_BUBBLE_CLASS =
  "bg-secondary group-[.is-user]:ml-0 group-[.is-user]:bg-secondary";

/** A side bubble's corners: square at the bottom left, against the avatar, unless the next bubble joins it. */
export function sideBubbleRadius(joinsNext: boolean): string {
  const r = "clamp(0.75rem, var(--radius), 1rem)";
  return joinsNext ? r : `${r} ${r} ${r} 0`;
}

/**
 * The frame of a coordinator reply bubble in the chat (a reply that is not
 * plain text): `children` in a fit-width column, with the Eva name above (when
 * `showName`, with the time `at`) and the Eva mark at the bottom left (when
 * `showAvatar`), as
 * `EvaTeammateTurn` draws a plain-text reply.
 */
export function EvaReplyFrame({
  showName,
  showAvatar,
  at,
  model,
  children,
}: {
  showName: boolean;
  showAvatar: boolean;
  at?: number;
  model?: SenderModel;
  children: ReactNode;
}) {
  return (
    <div className="flex w-full min-w-0 flex-col items-start gap-0.5">
      {showName ? (
        <TeammateName name={EVA_TEAMMATE_NAME} at={at} model={model} />
      ) : null}
      <div className="flex min-w-0 max-w-full items-end gap-2">
        <div className="shrink-0" style={AVATAR_SLOT_STYLE}>
          {showAvatar ? <IconEva title="Eva" size={CHAT_AVATAR_SIZE} /> : null}
        </div>
        <div className="min-w-0 w-fit max-w-full">{children}</div>
      </div>
    </div>
  );
}

/** The model that wrote an Eva turn, its provider, and the account it ran on. */
export interface SenderModel {
  provider: ComponentProps<typeof ProviderIcon>["provider"];
  label: string;
  account?: string;
}

/**
 * A teammate's first name above their bubble, 36px in so it lines up with the
 * bubble, then " · " and the clock time when `at` is set, then " · " and the
 * turn's provider icon when `model` is set, with the model and account in a
 * tooltip.
 */
export function TeammateName({
  name,
  pii = false,
  at,
  model,
}: {
  name: string;
  pii?: boolean;
  at?: number;
  model?: SenderModel;
}) {
  return (
    <span className="pl-9 text-2xs text-muted-foreground">
      <span {...(pii ? { "data-pii": true } : {})} className="font-medium">
        {name}
      </span>
      {at !== undefined ? <SenderTime at={at} /> : null}
      {model ? <SenderModelLabel model={model} /> : null}
    </span>
  );
}

function SenderModelLabel({ model }: { model: SenderModel }) {
  return (
    <span className="text-muted-foreground/70">
      {" · "}
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex align-[-2px]">
            <ProviderIcon provider={model.provider} size={12} />
          </span>
        </TooltipTrigger>
        <TooltipContent>
          {[model.label, model.account]
            .filter((part) => part !== undefined)
            .join(" · ")}
        </TooltipContent>
      </Tooltip>
    </span>
  );
}

/**
 * A teammate's bubble with their avatar at the bottom left, as the chat draws
 * every message from someone else. Eva's plain-text replies use it too.
 */
export function TeammateBubbleRow({
  avatar,
  joinsNext,
  children,
}: {
  avatar: ReactNode;
  joinsNext: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 max-w-full items-end gap-2">
      <div className="shrink-0" style={AVATAR_SLOT_STYLE}>
        {joinsNext ? null : avatar}
      </div>
      <MessageContent
        className={cn(USER_BUBBLE_CLASS, SIDE_BUBBLE_CLASS)}
        style={{ borderRadius: sideBubbleRadius(joinsNext) }}
      >
        {children}
      </MessageContent>
    </div>
  );
}

/**
 * Eva's plain-text reply as a teammate's message (`isPlainTextReply`): the
 * name above (when `showName`), the Eva mark at the bottom left, the same
 * side bubble. The fixed Eva profile; no user record.
 */
export function EvaTeammateTurn({
  showName = true,
  joinsNext = false,
  capWidth = false,
  at,
  model,
  children,
}: {
  showName?: boolean;
  joinsNext?: boolean;
  capWidth?: boolean;
  at?: number;
  model?: SenderModel;
  children: ReactNode;
}) {
  const row = (
    <TeammateBubbleRow
      avatar={<IconEva title="Eva" size={CHAT_AVATAR_SIZE} />}
      joinsNext={joinsNext}
    >
      {children}
    </TeammateBubbleRow>
  );
  return (
    <div className="flex flex-col items-start gap-0.5">
      {showName ? (
        <TeammateName name={EVA_TEAMMATE_NAME} at={at} model={model} />
      ) : null}
      {capWidth ? <div className="min-w-0 max-w-[70%]">{row}</div> : row}
    </div>
  );
}

/**
 * One read-only message under "View message", on the left: its sender row
 * (Eva or the task) over its bubble (`ViewedMessageSender`). No actions.
 */
export function ViewedMessage({
  sender,
  at,
  content,
}: {
  sender: ViewedMessageSender;
  at?: number;
  content: string;
}) {
  const prose = (
    <Markdown mode="static" components={CHAT_MARKDOWN_COMPONENTS}>
      {content}
    </Markdown>
  );
  if (sender.kind === "eva" && isPlainTextReply({ content })) {
    return (
      <AIMessage from="user" className="ml-0 mr-auto justify-start gap-1.5">
        <EvaTeammateTurn at={at}>{prose}</EvaTeammateTurn>
      </AIMessage>
    );
  }
  const tinted = sender.kind === "eva" || sender.kind === "ave";
  return (
    <AIMessage from="assistant" className="gap-1">
      {sender.kind === "eva" ? <EvaSenderRow at={at} /> : null}
      {sender.kind === "task" ? (
        <SenderRow
          icon={<IconChecklist aria-hidden className="size-4 shrink-0" />}
          name={sender.label}
          at={at}
        />
      ) : null}
      <div className="w-fit min-w-0 max-w-full">
        {tinted ? (
          <MessageContent className={TINTED_BUBBLE_CLASS}>{prose}</MessageContent>
        ) : (
          <MessageContent
            className={cn(SIDE_BUBBLE_CLASS, "py-2 group-[.is-assistant]:px-3")}
            style={{ borderRadius: sideBubbleRadius(true) }}
          >
            {prose}
          </MessageContent>
        )}
      </div>
    </AIMessage>
  );
}
