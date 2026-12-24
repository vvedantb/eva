import { useEffect, useRef } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { useNavigate } from "@tanstack/react-router";
import { useQueryState } from "nuqs";
import { IconInbox } from "@tabler/icons-react";
import {
  inboxChatRefFromHref,
  inboxHistoryRow,
  inboxRows,
  type InboxRow,
} from "@eva/shared/inbox";
import { isInternalAppHref } from "@eva/shared/safeUrl";
import { usePageTitleSync } from "@/lib/contexts/PageTitleContext";
import { inboxHistoryParser, inboxSelectedParser } from "@/lib/search-params";
import { PageHeader } from "@/lib/components/PageHeader";
import { ResizablePanelLayout } from "@/lib/components/ResizablePanelLayout";
import { InboxList } from "@/lib/components/inbox/InboxList";
import { InboxActionBar } from "@/lib/components/inbox/InboxActionBar";
import {
  answerInInboxFrame,
  InboxPagePreview,
} from "@/lib/components/inbox/InboxPagePreview";
import { useDismissNotification } from "@/lib/components/notifications/useDismissNotification";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

export function InboxClient({
  repoId,
}: {
  repoId?: Id<"githubRepos">;
} = {}) {
  const navigate = useNavigate();
  usePageTitleSync("Inbox");
  const [history, setHistory] = useQueryState("history", inboxHistoryParser);
  const waiting = useQuery(
    api.needsYou.list,
    history ? "skip" : repoId === undefined ? {} : { repoId },
  );
  const feed = useQuery(api.notifications.list, history ? { history: true } : "skip");
  const rows: InboxRow[] | undefined = history
    ? feed
        ?.filter((n) => repoId === undefined || n.repoId === repoId)
        .map(inboxHistoryRow)
    : waiting && inboxRows(waiting);
  const repos = useQuery(api.githubRepos.list, {});
  const repoById = new Map<Id<"githubRepos">, RepoWithLogo>(
    (repos ?? []).map((repo) => [repo._id, repo]),
  );
  const [selectedKey, setSelectedKey] = useQueryState("item", inboxSelectedParser);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const dismissNotification = useDismissNotification();

  const selected =
    rows?.find((row) => row.key === selectedKey) ?? rows?.[0];

  const select = (row: InboxRow | undefined) => setSelectedKey(row?.key ?? null);

  const open = (row: InboxRow) => {
    if (row.href && isInternalAppHref(row.href)) {
      navigate(hrefToNavigateOptions(row.href));
    }
  };

  const dismiss = (row: InboxRow) => {
    if (!row.dismissId || !rows) return;
    const index = rows.findIndex((r) => r.key === row.key);
    const next = rows[index + 1] ?? rows[index - 1];
    dismissNotification(row.dismissId);
    if (row.key === selected?.key) select(next);
  };

  const answer = (row: InboxRow) => answerInInboxFrame(frameRef.current, row);

  const runCommand = (command: InboxKeyCommand, list: InboxRow[]) => {
    const index = selected ? list.findIndex((r) => r.key === selected.key) : -1;
    if (command === "next" || command === "previous") {
      const step = command === "next" ? 1 : -1;
      select(list[Math.min(Math.max(index + step, 0), list.length - 1)]);
    } else if (command === "clear") {
      setSelectedKey(null);
    } else if (selected) {
      if (command === "open") open(selected);
      else if (command === "dismiss") dismiss(selected);
      else if (command === selected.action) answer(selected);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const command = inboxKeyCommand(e);
      if (!command || !rows || rows.length === 0) return;
      e.preventDefault();
      runCommand(command, rows);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="flex-1 h-full min-h-0 overflow-hidden animate-in fade-in duration-300">
      <ResizablePanelLayout
        storageKey="inbox-split"
        leftDefaultSize="36%"
        leftMinWidthPx={300}
        rightMinWidthPx={360}
        defaultRightCollapsed={false}
        mobilePaneLabels={{ left: "Inbox", right: "Chat" }}
        leftPanel={() => (
          <div className="flex h-full min-h-0 flex-col overflow-hidden">
            <PageHeader title="Inbox" layout="wide" />
            <InboxList
              rows={rows}
              history={history}
              repoById={repoById}
              selectedKey={selected?.key ?? null}
              onSelect={select}
              onHistoryChange={(next) => {
                setSelectedKey(null);
                void setHistory(next ? true : null);
              }}
            />
          </div>
        )}
        rightPanel={() => (
          <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
            {selected?.href && isInternalAppHref(selected.href) ? (
              <InboxPagePreview
                href={selected.href}
                chatOnly={inboxShowsChatOnly(selected)}
                frameRef={frameRef}
              />
            ) : selected ? (
              <div className="min-h-0 flex-1 overflow-y-auto scrollbar">
                <div className="mx-auto w-full max-w-2xl space-y-2 px-6 py-6">
                  <h2 className="text-lg font-medium tracking-tight text-balance text-foreground">
                    {selected.title}
                  </h2>
                  {selected.detail ? (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                      {selected.detail}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-center">
                <IconInbox className="size-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Nothing waiting on you</p>
              </div>
            )}
            {selected ? (
              <InboxActionBar
                row={selected}
                onAnswer={() => answer(selected)}
                onOpen={
                  selected.href && isInternalAppHref(selected.href)
                    ? () => open(selected)
                    : undefined
                }
                onDismiss={selected.dismissId ? () => dismiss(selected) : undefined}
              />
            ) : null}
          </div>
        )}
      />
    </div>
  );
}

function inboxShowsChatOnly(row: InboxRow): boolean {
  if (row.href === undefined || row.threadRootId !== undefined || row.href.includes("thread=")) return false;
  return inboxChatRefFromHref(row.href) !== undefined;
}

type InboxKeyCommand =
  | "next"
  | "previous"
  | "open"
  | "reply"
  | "answer"
  | "dismiss"
  | "clear";

const INBOX_KEYS: Record<string, InboxKeyCommand> = {
  ArrowDown: "next",
  ArrowUp: "previous",
  Enter: "open",
  r: "reply",
  q: "answer",
  e: "dismiss",
  Escape: "clear",
};

function inboxKeyCommand(e: KeyboardEvent): InboxKeyCommand | undefined {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return undefined;
  const target = e.target;
  if (target instanceof HTMLElement) {
    if (target.isContentEditable) return undefined;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return undefined;
    if (e.key === "Enter" && target.tagName === "BUTTON") return undefined;
  }
  return INBOX_KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
}
