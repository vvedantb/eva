import type { ReactNode } from "react";
import { IconChecklist } from "@tabler/icons-react";
import { cn, Markdown, Message as AIMessage, MessageContent } from "@vvedantb/ui";
import { IconEva } from "@vvedantb/ui/brand";
import type { ViewedMessageSender } from "@eva/shared";
import { EVA_TEAMMATE_NAME, isPlainTextReply } from "@eva/shared/evaReply";
import { CHAT_MARKDOWN_COMPONENTS } from "./ChatMarkdownLink";
import { EvaSenderRow, SenderRow } from "./EvaSenderRow";

export const TINTED_BUBBLE_CLASS =
  "rounded-surface bg-surface-secondary py-2 group-[.is-assistant]:px-3";

export const USER_BUBBLE_CLASS =
  "group px-3 py-2 text-foreground group-[.is-user]:text-foreground";

export const OWN_BUBBLE_CLASS =
  "rounded-surface bg-primary/10 group-[.is-user]:bg-primary/10";

export const SIDE_BUBBLE_CLASS =
  "bg-secondary group-[.is-user]:ml-0 group-[.is-user]:bg-secondary";

export function sideBubbleRadius(joinsNext: boolean): string {
  const r = "clamp(0.75rem, var(--radius), 1rem)";
  return joinsNext ? r : `${r} ${r} ${r} 0`;
}

export function EvaReplyFrame({
  showSender,
  children,
}: {
  showSender: boolean;
  children: ReactNode;
}) {
  return (
    <div className="w-full min-w-0">
      {showSender ? <EvaSenderRow /> : null}
      <div className="mt-1 min-w-0 w-fit max-w-full">{children}</div>
    </div>
  );
}

export function TeammateName({
  name,
  pii = false,
}: {
  name: string;
  pii?: boolean;
}) {
  return (
    <span
      {...(pii ? { "data-pii": true } : {})}
      className="pl-9 text-2xs font-medium text-muted-foreground"
    >
      {name}
    </span>
  );
}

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
      <div className="size-4 shrink-0">{joinsNext ? null : avatar}</div>
      <MessageContent
        className={cn(USER_BUBBLE_CLASS, SIDE_BUBBLE_CLASS)}
        style={{ borderRadius: sideBubbleRadius(joinsNext) }}
      >
        {children}
      </MessageContent>
    </div>
  );
}

export function EvaTeammateTurn({
  showName = true,
  joinsNext = false,
  capWidth = false,
  children,
}: {
  showName?: boolean;
  joinsNext?: boolean;
  capWidth?: boolean;
  children: ReactNode;
}) {
  const row = (
    <TeammateBubbleRow
      avatar={<IconEva title="Eva" size={16} />}
      joinsNext={joinsNext}
    >
      {children}
    </TeammateBubbleRow>
  );
  return (
    <div className="flex flex-col items-start gap-0.5">
      {showName ? <TeammateName name={EVA_TEAMMATE_NAME} /> : null}
      {capWidth ? <div className="min-w-0 max-w-[70%]">{row}</div> : row}
    </div>
  );
}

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
        <EvaTeammateTurn>{prose}</EvaTeammateTurn>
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
