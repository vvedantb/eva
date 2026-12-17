import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { HashPickerPreview } from "./_components/HashPickerPreview";
import { useLayoutEffect, useRef, useState } from "react";
import { ActivityTasks, Button, Markdown, WebPreview } from "@vvedantb/ui";
import type { ActivityStep } from "@vvedantb/ui";
import { IconFileText, IconGitFork } from "@tabler/icons-react";
import { AssistantCiteToolbar } from "@/lib/components/chat/AssistantCiteToolbar";
import { DEMO_ASSISTANT_CITATION } from "@eva/shared/assistantCitation";
import { PendingCitationChips } from "@/lib/components/chat/PendingCitationChips";
import { PendingSnapshotChips } from "@/lib/components/chat/PendingSnapshotChips";
import { PendingWebMcpChips } from "@/lib/components/chat/PendingWebMcpChips";
import {
  coordinatorWakeMessage,
  toSandboxFilePath,
  updateFoldLabel,
  type DiffSize,
} from "@eva/shared";

const demoRow = (_id: string, content: string) => ({ _id, content });
import { ContextUsageDisplay } from "@/lib/components/context-usage";
import { DiffsToolbar } from "@/lib/components/sandbox/DiffsToolbar";
import { PreviewSnapshotButton } from "@/lib/components/sandbox/PreviewSnapshotButton";
import { PreviewWebMcpButton } from "@/lib/components/sandbox/PreviewWebMcpButton";
import { DEMO_PREVIEW_SNAPSHOT } from "@/lib/components/sandbox/previewSnapshot";
import { DEMO_WEBMCP_DISCOVERY } from "@/lib/components/sandbox/previewWebMcp";
import { PendingCitationsProvider } from "@/lib/contexts/PendingCitationsContext";
import { PendingPreviewSnapshotsProvider } from "@/lib/contexts/PendingPreviewSnapshotsContext";
import { PendingWebMcpProvider } from "@/lib/contexts/PendingWebMcpContext";
import { ThreadFindBar } from "@/lib/components/chat/ThreadFindBar";
import {
  collectThreadFindDocuments,
  DEMO_THREAD_FIND_MESSAGES,
  DEMO_THREAD_FIND_QUERY,
} from "@/lib/components/chat/threadFind";
import { ChatRecapCard } from "@/lib/components/chat/_components/ChatRecapCard";
import type { FeedbackSentiment } from "@eva/shared/chatFeedback";
import { RepoGate, RepoProvider, useRepo } from "@/lib/contexts/RepoContext";
import { PreviewPanelNavBar } from "@/routes/_repo/$owner/$repo/sessions/_components/PreviewPanelNavBar";
import { FILL_PREVIEW_VIEWPORT } from "@/routes/_repo/$owner/$repo/sessions/_utils/previewViewport";
import { MessageForkDialog } from "@/lib/components/chat/MessageForkDialog";
import { SentMessageLine } from "@/lib/components/chat/SystemMessageLine";
import { ViewedMessage } from "@/lib/components/chat/MessageBubble";
import {
  ConversationLine,
  FoldedLines,
  ProjectUpdateLine,
} from "@/lib/components/chat/UpdateFold";
import { SandboxStartupSteps } from "@/lib/components/sandbox/SandboxStartupSteps";
import {
  DEMO_FORK_MESSAGES,
  DEMO_FORK_PREFIX,
} from "@/lib/components/chat/messageFork";

const FEATURES = [
  "cite",
  "snapshot",
  "diffs-files",
  "ignore-whitespace",
  "pr-size",
  "context-meter",
  "webmcp",
  "thread-find",
  "message-fork",
  "preview-tools",
  "activity-trace",
  "recap",
  "view-message",
  "hash-picker",
] as const;

const searchSchema = z.object({
  feature: z.enum(FEATURES).catch("cite"),
});

export const Route = createFileRoute("/dev/feature-previews")({
  validateSearch: searchSchema,
  beforeLoad: () => {
    if (!import.meta.env.DEV) {
      throw redirect({ to: "/" });
    }
  },
  component: FeaturePreviewsPage,
});

function FeaturePreviewsPage() {
  const { feature } = Route.useSearch();
  if (feature === "snapshot") return <SnapshotPreview />;
  if (feature === "diffs-files") return <DiffsFilesPreview />;
  if (feature === "ignore-whitespace") return <IgnoreWhitespacePreview />;
  if (feature === "pr-size") return <PrSizePreview />;
  if (feature === "context-meter") return <ContextMeterPreview />;
  if (feature === "webmcp") return <WebMcpPreview />;
  if (feature === "thread-find") return <ThreadFindPreview />;
  if (feature === "message-fork") return <MessageForkPreview />;
  if (feature === "preview-tools") return <PreviewToolsPreview />;
  if (feature === "activity-trace") return <ActivityTracePreview />;
  if (feature === "recap") return <RecapPreview />;
  if (feature === "view-message") return <ViewMessagePreview />;
  if (feature === "hash-picker") return <HashPickerPreview />;
  return <CitePreview />;
}

const DEMO_TRACE_STEPS: ActivityStep[] = [
  {
    type: "thinking",
    label: "Thought",
    detail: "I will read the activity code first, then run the type check.",
    status: "complete",
  },
  {
    type: "read",
    label: "Read activity-tasks.tsx",
    path: "packages/ui/src/ai-elements/activity-tasks.tsx",
    status: "complete",
  },
  {
    type: "edit",
    label: "Edited trace.tsx",
    path: "packages/ui/src/ai-elements/trace.tsx",
    edits: [{ oldText: "gap-1", newText: "gap-2" }],
    durationMs: 1200,
    status: "complete",
  },
  {
    type: "bash",
    label: "Ran command",
    detail: "pnpm tsc --noEmit",
    command: "pnpm tsc --noEmit",
    output: { text: "src/a.tsx(12,3): error TS2322", exitCode: 2 },
    isError: true,
    durationMs: 8200,
    status: "complete",
  },
  {
    type: "thinking",
    label: "Thought",
    detail: "The type check failed. A subagent can find every caller.",
    status: "complete",
  },
  {
    type: "subtask",
    label: "Explore: find activity consumers",
    toolUseId: "demo-agent",
    status: "active",
  },
  {
    type: "search_code",
    label: "Searched code",
    detail: "ActivityTasks",
    parentToolUseId: "demo-agent",
    durationMs: 1400,
    status: "complete",
  },
  {
    type: "thinking",
    label: "Thought",
    detail: "Two callers render the old Reasoning fold. Both move to Trace.",
    parentToolUseId: "demo-agent",
    durationMs: 12000,
    status: "complete",
  },
  {
    type: "search_code",
    label: "Searching code",
    detail: "Reasoning",
    parentToolUseId: "demo-agent",
    status: "active",
  },
  {
    type: "todos",
    label: "Updated task list",
    status: "active",
    todos: [
      { content: "Read activity code", status: "completed" },
      { content: "Build the Trace line", status: "completed" },
      { content: "Move reasoning onto Trace", status: "in_progress" },
      { content: "Verify in the browser", status: "pending" },
    ],
  },
];

const DEMO_STARTUP_ACTIVITY = JSON.stringify([
  { type: "tool", label: "Creating sandbox...", status: "complete" },
  { type: "tool", label: "Fetching base branch...", status: "complete" },
  { type: "tool", label: "Setting up branch...", status: "active" },
  { type: "tool", label: "Restoring seeded runtime...", status: "pending" },
  {
    type: "tool",
    label: "Launching background commands...",
    status: "pending",
  },
  { type: "tool", label: "Running startup commands...", status: "pending" },
]);

function ActivityTracePreview() {
  const [openedFile, setOpenedFile] = useState<string>();
  return (
    <div className="min-h-dvh bg-background px-10 py-12 text-foreground">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Activity timeline
      </p>
      <h1 className="mt-1 text-xl font-medium">Trace lines</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {openedFile ? `Opened ${openedFile}` : "Click a file chip to open it."}
      </p>
      <div className="mt-8 grid max-w-5xl grid-cols-2 gap-10">
        <div className="space-y-8">
          <ActivityTasks
            steps={DEMO_TRACE_STEPS}
            isStreaming
            onOpenFile={setOpenedFile}
          />
        </div>
        <div className="space-y-8">
          <SandboxStartupSteps activity={DEMO_STARTUP_ACTIVITY} />
          <ActivityTasks steps={DEMO_TRACE_STEPS} duration="1m 32s" />
        </div>
      </div>
    </div>
  );
}

function CitePreview() {
  const quoteRef = useRef<HTMLParagraphElement>(null);
  const [forcedTarget, setForcedTarget] = useState<{
    messageId: string;
    text: string;
    x: number;
    y: number;
  }>();

  useLayoutEffect(() => {
    const quote = quoteRef.current;
    if (!quote) return;
    const rect = quote.getBoundingClientRect();
    setForcedTarget({
      messageId: DEMO_ASSISTANT_CITATION.messageId,
      text: DEMO_ASSISTANT_CITATION.text,
      x: rect.left + Math.min(rect.width / 2, 180),
      y: rect.top,
    });
  }, []);

  return (
    <PendingCitationsProvider initialItems={[DEMO_ASSISTANT_CITATION]}>
      <div className="min-h-dvh bg-background px-10 py-12 text-foreground">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Cite-selection chips
        </p>
        <h1 className="mt-1 text-xl font-medium">Quote Eva, then send</h1>
        <div
          className="mt-8 max-w-xl rounded-lg border border-border bg-card p-5"
          data-message-id={DEMO_ASSISTANT_CITATION.messageId}
        >
          <p className="text-xs text-muted-foreground">Eva</p>
          <div
            className="mt-2 text-sm leading-6"
            data-assistant-cite-source={DEMO_ASSISTANT_CITATION.messageId}
          >
            <p ref={quoteRef}>{DEMO_ASSISTANT_CITATION.text}</p>
            <p className="mt-3 text-muted-foreground">
              I can wire the invoices table next if you want that empty state to
              match production.
            </p>
          </div>
        </div>
        <div className="mt-10 max-w-xl rounded-lg border border-border bg-card p-3">
          <p className="mb-2 text-xs text-muted-foreground">Attached to send</p>
          <PendingCitationChips />
          <div className="rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
            Ask Eva to revise this copy…
          </div>
        </div>
        {forcedTarget ? (
          <AssistantCiteToolbar forcedTarget={forcedTarget} />
        ) : null}
      </div>
    </PendingCitationsProvider>
  );
}

const DEMO_DIFF_FILE = "apps/web/src/billing/InvoiceList.tsx";

function DiffsFilesPreview() {
  const fileParam = toSandboxFilePath(DEMO_DIFF_FILE);
  return (
    <div className="min-h-dvh bg-background px-10 py-12 text-foreground">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Diffs → Files
      </p>
      <h1 className="mt-1 text-xl font-medium">Open this change in Files</h1>
      <div className="mt-8 max-w-2xl overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex items-center gap-2 border-b border-border bg-surface-secondary/95 px-3 py-2">
          <span className="min-w-0 flex-1 truncate font-mono text-xs">
            <span className="text-muted-foreground">apps/web/src/billing/</span>
            <span className="font-medium">InvoiceList.tsx</span>
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Open InvoiceList.tsx in Files`}
            data-testid="open-in-files"
          >
            <IconFileText className="size-4" />
          </Button>
        </div>
        <pre className="px-3 py-3 font-mono text-xs leading-6 text-muted-foreground">
          {`@@ -12,6 +12,7 @@
  return (
    <ul>
+     <li>Last four invoices</li>
    </ul>
  );`}
        </pre>
      </div>
      <div className="mt-6 max-w-2xl rounded-lg border border-border bg-card px-3 py-2">
        <p className="text-xs text-muted-foreground">Files deep-link</p>
        <p
          className="mt-1 font-mono text-sm text-foreground"
          data-testid="files-deeplink"
        >
          /sessions/12/files?file={fileParam}
        </p>
      </div>
    </div>
  );
}

const DEMO_DIFF_SIZE: DiffSize = {
  total: { files: 14, additions: 2034, deletions: 61 },
  byKind: {
    code: { files: 6, additions: 287, deletions: 41 },
    tests: { files: 4, additions: 512, deletions: 12 },
    mocks: { files: 2, additions: 168, deletions: 0 },
    generated: { files: 2, additions: 1067, deletions: 8 },
  },
};

function PrSizePreview() {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="px-10 pt-12">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          PR size split
        </p>
        <h1 className="mt-1 text-xl font-medium">
          How much of this diff is code?
        </h1>
      </div>
      <div className="mt-8 flex items-center justify-end border-y border-border px-4 py-1">
        <DiffsToolbar
          size={DEMO_DIFF_SIZE}
          scopedCommit={null}
          onClearScope={() => {}}
          diffView="unified"
          onDiffViewChange={() => {}}
          wrapLines={false}
          onWrapLinesChange={() => {}}
          ignoreWhitespace={false}
          onIgnoreWhitespaceChange={() => {}}
          allExpanded
          onExpandAll={() => {}}
          onCollapseAll={() => {}}
          isLoading={false}
          onRefresh={() => {}}
          treeOpen
          onTreeOpenChange={() => {}}
        />
      </div>
    </div>
  );
}

function IgnoreWhitespacePreview() {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="px-10 pt-12">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Ignore whitespace
        </p>
        <h1 className="mt-1 text-xl font-medium">Hide indent-only noise</h1>
      </div>
      <div className="mt-8 border-y border-border">
        <DiffsToolbar
          size={null}
          scopedCommit={null}
          onClearScope={() => {}}
          diffView="unified"
          onDiffViewChange={() => {}}
          wrapLines={false}
          onWrapLinesChange={() => {}}
          ignoreWhitespace
          onIgnoreWhitespaceChange={() => {}}
          allExpanded
          onExpandAll={() => {}}
          onCollapseAll={() => {}}
          isLoading={false}
          onRefresh={() => {}}
          treeOpen
          onTreeOpenChange={() => {}}
        />
      </div>
      <div className="mx-10 mt-6 max-w-2xl rounded-lg border border-border bg-card p-4">
        <p className="text-xs text-muted-foreground">
          Whitespace-only pairs dropped · real edit kept
        </p>
        <pre className="mt-3 font-mono text-xs leading-6">
          {`  const x = 1;
- return a;
+ return b;`}
        </pre>
      </div>
    </div>
  );
}

const DEMO_CONTEXT_USAGE = {
  usedTokens: 184_000,
  maxTokens: 200_000,
  model: "claude-opus-5",
  usage: {
    inputTokens: 12_400,
    outputTokens: 3_200,
    cachedInputReadTokens: 168_000,
    cachedInputWriteTokens: 800,
  },
  costs: { totalUSD: 2.41 },
};

function ContextMeterPreview() {
  return (
    <div className="min-h-dvh bg-background px-10 py-12 text-foreground">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Live context meter
      </p>
      <h1 className="mt-1 text-xl font-medium">Window occupancy, live</h1>
      <div className="mt-8 flex max-w-xl items-center justify-between rounded-lg border border-border bg-card px-4 py-3">
        <span className="text-sm font-medium">Billing empty state</span>
        <ContextUsageDisplay
          aggregated={DEMO_CONTEXT_USAGE}
          defaultOpen
          onCompact={() => {}}
        />
      </div>
    </div>
  );
}

function WebMcpPreview() {
  return (
    <PendingWebMcpProvider initialDiscoveries={[DEMO_WEBMCP_DISCOVERY]}>
      <div className="min-h-dvh bg-background px-10 py-12 text-foreground">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          WebMCP page tools
        </p>
        <h1 className="mt-1 text-xl font-medium">
          Call the page, don&apos;t click it
        </h1>
        <div className="mt-8 max-w-2xl overflow-hidden rounded-lg border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
            <span className="font-mono text-xs text-muted-foreground">
              localhost:5173/billing
            </span>
            <PreviewWebMcpButton
              iframeElement={null}
              seedDiscovery={DEMO_WEBMCP_DISCOVERY}
            />
          </div>
          <div className="p-6">
            <h2 className="text-lg font-medium">Billing</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Refund and retry are page tools, not buttons Eva has to hunt.
            </p>
          </div>
        </div>
        <div className="mt-8 max-w-2xl rounded-lg border border-border bg-card p-3">
          <p className="mb-2 text-xs text-muted-foreground">Attached to send</p>
          <PendingWebMcpChips />
        </div>
      </div>
    </PendingWebMcpProvider>
  );
}

function SnapshotPreview() {
  return (
    <PendingPreviewSnapshotsProvider initialSnapshots={[DEMO_PREVIEW_SNAPSHOT]}>
      <div className="min-h-dvh bg-background px-10 py-12 text-foreground">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Semantic preview snapshot
        </p>
        <h1 className="mt-1 text-xl font-medium">
          Page structure, not a screenshot
        </h1>
        <div className="mt-8 max-w-2xl overflow-hidden rounded-lg border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
            <span className="font-mono text-xs text-muted-foreground">
              localhost:5173/billing
            </span>
            <PreviewSnapshotButton
              iframeElement={null}
              seedSnapshot={DEMO_PREVIEW_SNAPSHOT}
            />
          </div>
          <div className="p-6">
            <h2 className="text-lg font-medium">Billing</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Current plan: Team. Failed to load invoices.
            </p>
          </div>
        </div>
        <div className="mt-8 max-w-2xl rounded-lg border border-border bg-card p-3">
          <p className="mb-2 text-xs text-muted-foreground">Attached to send</p>
          <PendingSnapshotChips />
        </div>
      </div>
    </PendingPreviewSnapshotsProvider>
  );
}

function ThreadFindPreview() {
  const documents = collectThreadFindDocuments(
    DEMO_THREAD_FIND_MESSAGES.map((message) => ({
      id: message.id,
      text: message.text,
    })),
  );
  return (
    <div
      className="relative min-h-dvh bg-background px-10 py-12 text-foreground"
      data-thread-find-scope=""
    >
      <ThreadFindBar
        documents={documents}
        defaultOpen
        defaultQuery={DEMO_THREAD_FIND_QUERY}
      />
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        In-thread find
      </p>
      <h1 className="mt-1 max-w-xl text-xl font-medium">
        Search this transcript
      </h1>
      <div className="mt-8 max-w-xl space-y-3">
        {DEMO_THREAD_FIND_MESSAGES.map((message) => (
          <div
            key={message.id}
            data-message-id={message.id}
            className={
              message.role === "user"
                ? "ml-auto max-w-[85%] rounded-lg bg-primary/10 px-3 py-2 text-sm"
                : "rounded-lg border border-border bg-card px-3 py-2 text-sm"
            }
          >
            <p className="text-2xs text-muted-foreground">
              {message.role === "user" ? "You" : "Eva"}
            </p>
            <p className="mt-1 leading-6">{message.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function MessageForkPreview() {
  return (
    <div className="min-h-dvh bg-background px-10 py-12 text-foreground">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Message fork
      </p>
      <h1 className="mt-1 text-xl font-medium">Branch a new chat here</h1>
      <div className="mt-8 max-w-xl space-y-3">
        {DEMO_FORK_MESSAGES.map((message) => {
          const included = DEMO_FORK_PREFIX.turns.some(
            (turn) => turn.messageId === message.id,
          );
          return (
            <div
              key={message.id}
              data-message-id={message.id}
              className={
                message.role === "user"
                  ? "ml-auto max-w-[85%] rounded-lg bg-primary/10 px-3 py-2 text-sm"
                  : "rounded-lg border border-border bg-card px-3 py-2 text-sm"
              }
            >
              <p className="text-2xs text-muted-foreground">
                {message.role === "user" ? "You" : "Eva"}
                {included ? "" : " · stays on original"}
              </p>
              <p className="mt-1 leading-6">{message.content}</p>
              {message.id === DEMO_FORK_PREFIX.throughMessageId ? (
                <button
                  type="button"
                  data-testid="message-fork-button"
                  aria-label="Fork from here"
                  className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground"
                >
                  <IconGitFork className="size-3.5" />
                  Fork from here
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      <MessageForkDialog
        prefix={DEMO_FORK_PREFIX}
        open
        onOpenChange={() => {}}
        onConfirm={() => undefined}
      />
    </div>
  );
}

function PreviewToolsPreview() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState("/billing");
  const [contain, setContain] = useState(false);
  const [poppedOut, setPoppedOut] = useState(false);
  return (
    <RepoProvider owner="vvedantb" repoParam="eva--web" passive>
      <RepoGate>
        <div className="min-h-dvh bg-background px-10 py-12 text-foreground">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Preview tools menu
          </p>
          <h1 className="mt-1 text-xl font-medium">
            One menu, not seven buttons
          </h1>
          <div className="mt-8 h-96 max-w-3xl overflow-hidden rounded-lg border border-border bg-card">
            <WebPreview
              ref={containerRef}
              className="h-full rounded-none border-0"
            >
              <PreviewPanelNavBar
                previewInfo={{ url: "http://localhost:5173", port: 5173 }}
                isLoading={false}
                onRefresh={() => {}}
                containerRef={containerRef}
                iframeElement={null}
                port={5173}
                onPortChange={() => {}}
                previewPath={path}
                onPathChange={setPath}
                viewport={FILL_PREVIEW_VIEWPORT}
                onToggleDevice={() => {}}
                contain={contain}
                onToggleContain={() => setContain(!contain)}
                popOut={{
                  active: poppedOut,
                  onToggle: () => setPoppedOut(!poppedOut),
                }}
              />
            </WebPreview>
          </div>
        </div>
      </RepoGate>
    </RepoProvider>
  );
}

const DEMO_RECAP_TEXT =
  "The agent found every place `pr_opened` is used and added a `pr_updated` trigger. Checks pass. One question waits for you: should a push to a draft PR fire it?";

function RecapCards() {
  const { repoId, basePath } = useRepo();
  const repo = { id: repoId, basePath };
  const [rating, setRating] = useState<{
    sentiment: FeedbackSentiment;
    comment: string | undefined;
  }>();
  const onRate = (sentiment: FeedbackSentiment | null, comment?: string) => {
    setRating(
      sentiment === null
        ? undefined
        : { sentiment, comment: comment ?? rating?.comment },
    );
    return Promise.resolve(null);
  };
  return (
    <div className="mt-8 flex max-w-xl flex-col gap-4">
      <ChatRecapCard
        kind="away"
        since={Date.now() - 3 * 60 * 60 * 1000}
        text={DEMO_RECAP_TEXT}
        rating={rating}
        onRate={onRate}
        repo={repo}
        onDismiss={() => {}}
      />
      <ChatRecapCard
        kind="away"
        since={Date.now() - 7 * 24 * 60 * 60 * 1000}
        text={DEMO_RECAP_TEXT}
        rating={{ sentiment: "positive", comment: undefined }}
        onRate={onRate}
        repo={repo}
        onDismiss={() => {}}
      />
      <ChatRecapCard
        kind="full"
        since={0}
        text={undefined}
        rating={undefined}
        onRate={onRate}
        repo={repo}
        onDismiss={() => {}}
      />
    </div>
  );
}

function RecapPreview() {
  return (
    <RepoProvider owner="vvedantb" repoParam="eva--web" passive>
      <RepoGate>
        <div className="min-h-dvh bg-background px-10 py-12 text-foreground">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Chat recap
          </p>
          <h1 className="mt-1 text-xl font-medium">
            Since when, and was it helpful
          </h1>
          <RecapCards />
        </div>
      </RepoGate>
    </RepoProvider>
  );
}

const DEMO_SENT_TO_TASK = `Please rename the **Save** button to **Save draft** on the settings page.

- Keep the keyboard shortcut.
- Run \`tsc\` before you commit.`;

const DEMO_SENT_VIA_MCP =
  "The nightly check found 2 failing tests in `checkout.test.ts`. Please fix them and open a PR.";

const DEMO_TASK = "#83 Fix main's failing lint";
const DEMO_LONG_TASK =
  "#84 Fix main's failing lint so the check is green for every PR again";

function DemoConversation({ task }: { task: string }) {
  return (
    <div className="flex flex-col gap-3">
      <ViewedMessage sender={{ kind: "eva" }} at={Date.now() - 600_000}>
        <Markdown>{DEMO_SENT_TO_TASK}</Markdown>
      </ViewedMessage>
      <ViewedMessage
        sender={{ kind: "task", label: task }}
        at={Date.now() - 120_000}
      >
        <Markdown>{"Done. The button reads **Save draft** and `tsc` passes."}</Markdown>
      </ViewedMessage>
    </div>
  );
}

function ViewMessagePreview() {
  return (
    <div className="min-h-dvh bg-background px-10 py-12 text-foreground">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        System lines
      </p>
      <h1 className="mt-1 text-xl font-medium">View message</h1>
      <div className="mt-8 flex max-w-2xl flex-col gap-4">
        <ConversationLine
          opener="messaged"
          name={DEMO_TASK}
          conversation={<DemoConversation task={DEMO_TASK} />}
        />
        <SentMessageLine
          label="Automation: Nightly check"
          content={DEMO_SENT_VIA_MCP}
          sender={{ kind: "other" }}
        />
        <div className="w-[420px] self-center">
          <ConversationLine
            opener="fromTask"
            name={DEMO_LONG_TASK}
            conversation={<DemoConversation task={DEMO_LONG_TASK} />}
          />
        </div>
        <FoldedLines label={updateFoldLabel(2)}>
          <ConversationLine
            opener="messaged"
            name={DEMO_TASK}
            conversation={<DemoConversation task={DEMO_TASK} />}
          />
          <ProjectUpdateLine
            updates={[
              {
                update: demoRow("u1", coordinatorWakeMessage(["- #83 Fix main's failing lint finished a turn."])),
                reply: demoRow("r1", "Noted. #83 is ready to merge."),
              },
              {
                update: demoRow("u2", coordinatorWakeMessage(["- PR #1993 checks pass."])),
                reply: demoRow("r2", "Noted. Nothing needs you."),
              },
            ]}
          />
        </FoldedLines>
      </div>
    </div>
  );
}
