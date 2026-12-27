import { api } from "@eva/backend";
import { SLEEP_EVA_LABEL } from "@eva/shared";
import {
  COMPUTER_COPY,
  COMPUTER_DOT_TONE,
  computerStats,
  computerStatus,
  computerSystemLabel,
  sandboxesRunningLabel,
} from "@eva/shared/computers";
import {
  Badge,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ListEnter,
  StatusDot,
  cn,
} from "@vvedantb/ui";
import {
  IconChevronDown,
  IconDots,
  IconPencil,
  IconPlayerStop,
  IconStar,
  IconStarOff,
  IconTrash,
} from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { SleepControlTooltip } from "@/lib/components/sandbox/SleepControlTooltip";
import { catchMutationError } from "@/lib/utils/mutationToast";

type Computer = FunctionReturnType<typeof api.computers.list>[number];
type AwakeChat = FunctionReturnType<typeof api.computers.awakeChats>[number];

export function ComputerCard({
  computer,
  chats,
  now,
  index,
  onRename,
  onRemove,
}: {
  computer: Computer;
  chats: AwakeChat[];
  now: number;
  index: number;
  onRename: () => void;
  onRemove: () => void;
}) {
  const setDefault = useMutation(api.computers.setDefault);
  const status = computerStatus(computer, now);
  const system = computerSystemLabel(computer, now);
  const stats = computerStats(computer, now);
  const DefaultIcon = computer.isDefault ? IconStarOff : IconStar;
  return (
    <ListEnter index={index} className="px-4 py-3">
      <Collapsible>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <StatusDot tone={COMPUTER_DOT_TONE[status.kind]} size="md" />
              <p className="truncate text-sm font-medium">{computer.name}</p>
              {computer.isDefault ? <Badge variant="secondary" className="h-4 shrink-0 px-1.5 text-3xs">
                  Default
                </Badge> : null}
            </div>
            <div
              className={cn(
                "flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground",
                status.kind === "failed" && "text-destructive",
              )}
            >
              <span>{status.label}</span>
              {chats.length > 0 ? (
                <>
                  <span aria-hidden>·</span>
                  <CollapsibleTrigger className="group flex items-center gap-1 font-medium text-foreground max-sm:min-h-10">
                    {sandboxesRunningLabel(chats.length)}
                    <IconChevronDown
                      size={12}
                      className="transition-transform group-data-[state=open]:rotate-180"
                    />
                  </CollapsibleTrigger>
                </>
              ) : null}
            </div>
            {stats.length > 0 ? (
              <dl className="flex flex-wrap gap-x-6 gap-y-1 py-1">
                {stats.map(({ label, value }) => (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="text-sm tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {system ? <p className="text-xs text-muted-foreground">{system}</p> : null}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="icon-sm"
                variant="ghost"
                className="max-sm:size-10"
                aria-label={`Actions for ${computer.name}`}
              >
                <IconDots size={16} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onRename}>
                <IconPencil size={14} />
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  void catchMutationError(
                    setDefault({ computerId: computer.isDefault ? null : computer._id }),
                    "Couldn't change the default computer",
                    "computer-default",
                  )
                }
              >
                <DefaultIcon size={14} />
                {computer.isDefault ? COMPUTER_COPY.clearDefault : COMPUTER_COPY.makeDefault}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={onRemove}>
                <IconTrash size={14} />
                Remove
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <CollapsibleContent>
          <ul className="mt-2 rounded-control bg-surface-secondary/60 py-1">
            {chats.map((chat) => (
              <AwakeChatRow key={chat.sessionId} chat={chat} />
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </ListEnter>
  );
}

function AwakeChatRow({ chat }: { chat: AwakeChat }) {
  const stop = useMutation(api.sessions.stopWorkSandbox);
  return (
    <li className="flex items-center gap-3 px-3 py-1.5">
      <div className="min-w-0 flex-1">
        {chat.href ? (
          <Link to={chat.href} className="block truncate text-sm hover:underline">
            {chat.title}
          </Link>
        ) : (
          <p className="truncate text-sm">{chat.title}</p>
        )}
        <p className="truncate text-xs text-muted-foreground">{chat.repoLabel}</p>
      </div>
      <SleepControlTooltip blocked={chat.working} label={SLEEP_EVA_LABEL}>
        <Button
          size="icon-sm"
          variant="ghost"
          className={cn(
            "text-destructive hover:text-destructive max-sm:size-10",
            chat.working && "cursor-not-allowed opacity-45",
          )}
          aria-disabled={chat.working || undefined}
          aria-label={`${SLEEP_EVA_LABEL}: ${chat.title}`}
          onClick={() => {
            if (chat.working) return;
            void catchMutationError(
              stop({ target: { sessionId: chat.sessionId } }),
              "Couldn't stop sandbox",
              "computer-chat-stop",
            );
          }}
        >
          <IconPlayerStop size={14} />
        </Button>
      </SleepControlTooltip>
    </li>
  );
}
