import { api } from "@eva/backend";
import { SLEEP_EVA_LABEL } from "@eva/shared";
import {
  COMPUTER_COPY,
  COMPUTER_DOT_TONE,
  computerStats,
  computerStatus,
  computerSummary,
  preparedApps,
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
  Progress,
  StatusDot,
  cn,
} from "@vvedantb/ui";
import {
  IconChevronDown,
  IconDeviceLaptop,
  IconDots,
  IconEraser,
  IconPencil,
  IconPlayerStop,
  IconStar,
  IconStarOff,
  IconTrash,
} from "@vvedantb/ui/icons";
import { Link } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { SleepControlTooltip } from "@/lib/components/sandbox/SleepControlTooltip";
import { catchMutationError } from "@/lib/utils/mutationToast";
import {
  RenamePopover,
  useRenamePopover,
} from "@/lib/components/rename/RenamePopover";

type Computer = FunctionReturnType<typeof api.computers.list>[number];
type AwakeChat = FunctionReturnType<typeof api.computers.awakeChats>[number];

export function ComputerCard({
  computer,
  isDefault,
  chats,
  now,
  index,
  onFreeSpace,
  onRemove,
}: {
  computer: Computer;
  isDefault: boolean;
  chats: AwakeChat[];
  now: number;
  index: number;
  onFreeSpace: () => void;
  onRemove: () => void;
}) {
  const setDefault = useMutation(api.computers.setDefault);
  const renameComputer = useMutation(api.computers.rename);
  const rename = useRenamePopover();
  const status = computerStatus(computer, now);
  const stats = computerStats(computer, now);
  const apps = preparedApps(computer);
  const DefaultIcon = isDefault ? IconStarOff : IconStar;
  return (
    <ListEnter index={index} className="px-4 py-3">
      <Collapsible>
        <RenamePopover
          noun="computer"
          title={computer.name}
          onSave={(name) => renameComputer({ computerId: computer._id, name })}
          rename={rename}
          align="end"
        >
          <div className="flex items-start gap-3">
            <IconDeviceLaptop size={24} className="mt-1 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-medium">{computer.name}</p>
                {isDefault ? <Badge variant="secondary" className="h-4 shrink-0 px-1.5 text-3xs">
                    Default
                  </Badge> : null}
              </div>
              <div
                className={cn(
                  "flex items-baseline gap-1.5 text-xs text-muted-foreground",
                  status.kind === "failed" && "text-destructive",
                )}
              >
                <StatusDot tone={COMPUTER_DOT_TONE[status.kind]} />
                <span className="min-w-0">{computerSummary(computer, now)}</span>
              </div>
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
              <DropdownMenuContent
                align="end"
                onCloseAutoFocus={rename.onMenuCloseAutoFocus}
              >
                <DropdownMenuItem onSelect={rename.request}>
                  <IconPencil size={14} />
                  Rename
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    void catchMutationError(
                      setDefault({ computerId: isDefault ? null : computer._id }),
                      "Couldn't change the default computer",
                      "computer-default",
                    )
                  }
                >
                  <DefaultIcon size={14} />
                  {isDefault ? COMPUTER_COPY.clearDefault : COMPUTER_COPY.makeDefault}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onFreeSpace}>
                  <IconEraser size={14} />
                  {COMPUTER_COPY.freeSpace}
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={onRemove}>
                  <IconTrash size={14} />
                  Remove
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </RenamePopover>
        {stats.length > 0 ? (
          <dl className="mt-3 grid grid-cols-3 gap-4">
            {stats.map(({ label, value, percent }) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-sm tabular-nums">{value}</dd>
                {percent === undefined ? null : (
                  <Progress
                    aria-label={label}
                    className="mt-1.5 h-1.5 bg-surface-secondary p-0"
                    value={Math.min(percent, 100)}
                  />
                )}
              </div>
            ))}
          </dl>
        ) : null}
        {apps.length > 0 ? (
          <div className="mt-3">
            <p className="text-xs text-muted-foreground">Prepared apps</p>
            <ul>
              {apps.map(({ label, state, problem }) => (
                <li key={label} className="py-1 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate">{label}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{state}</span>
                  </div>
                  {problem ? <p className="wrap-break-word text-xs text-muted-foreground">{problem}</p> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {chats.length > 0 ? (
          <CollapsibleTrigger className="group mt-2 flex items-center gap-1 text-xs font-medium max-sm:min-h-10">
            {sandboxesRunningLabel(chats.length)}
            <IconChevronDown
              size={12}
              className="transition-transform group-data-[state=open]:rotate-180"
            />
          </CollapsibleTrigger>
        ) : null}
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
