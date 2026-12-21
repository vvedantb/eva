import { lazy, Suspense, useState, type ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useQueryClient } from "@tanstack/react-query";
import { prDiffQuery } from "@/lib/prReviewQueries";
import { api, type Id } from "@eva/backend";
import { cn, Button, Markdown, RelativeDateTime } from "@vvedantb/ui";
import { IconAlertTriangle, IconGitPullRequest } from "@tabler/icons-react";
import type { ReviewTab } from "@/lib/search-params";
import { useKeepAliveTabSlide } from "@/lib/hooks/useKeepAliveTabSlide";
import { ReviewSummaryTab } from "./ReviewSummaryTab";
import { ReviewTimelineTab } from "./ReviewTimelineTab";
import { usePrOverview, type PrOverviewState } from "./usePrOverview";
import { MARKDOWN_CLASS, type PrOverview } from "./_components/prOverviewMeta";
import { PrComposer } from "./_components/PrComposer";
import { ReviewHeader } from "./_components/ReviewHeader";
import { ReviewTabNav } from "./_components/ReviewTabNav";
import {
  PullRequestsTab,
  type ReviewPullRequest,
} from "./_components/PullRequestsTab";
import {
  REVIEW_TAB_ORDER,
  SINGLE_PR_REVIEW_TABS,
} from "./_components/reviewTabMeta";

const loadDiffTab = () => import("./ReviewDiffTab");
const ReviewDiffTab = lazy(loadDiffTab);
type ReviewRow = FunctionReturnType<typeof api.github.listReviewBatch>["rows"][number];

interface ReviewTabsPanelProps {
  repoId: Id<"githubRepos">;
  prUrl?: string;
  prNumber?: number;
  activeTab: ReviewTab;
  onTabChange: (tab: ReviewTab) => void;
  placeholder?: ReactNode;
  initialRow?: ReviewRow;
  pullRequests?: {
    items: readonly ReviewPullRequest[];
    selectedId: Id<"pullRequests"> | undefined;
    onSelect: (id: Id<"pullRequests">) => void;
  };
}

export function ReviewTabsPanel({
  repoId,
  prUrl,
  prNumber,
  activeTab,
  onTabChange,
  placeholder,
  initialRow,
  pullRequests,
}: ReviewTabsPanelProps) {
  const tabs =
    pullRequests === undefined ? SINGLE_PR_REVIEW_TABS : REVIEW_TAB_ORDER;
  const [visited, setVisited] = useState(() => new Set([activeTab]));
  if (!visited.has(activeTab)) setVisited(new Set(visited).add(activeTab));
  const slide = useKeepAliveTabSlide(activeTab, tabs);
  const recapDoc = useQuery(
    api.docs.getRecapByPrUrl,
    prUrl && visited.has("summary") ? { repoId, prUrl } : "skip",
  );
  const { state, reload } = usePrOverview(repoId, prNumber);
  const overview = state.status === "ready" ? state.overview : null;
  const [codeCommit, setCodeCommit] = useState<string | null>(null);
  const [codeControlsSlot, setCodeControlsSlot] = useState<HTMLElement | null>(
    null,
  );

  const openCommit = (sha: string) => {
    setCodeCommit(sha);
    onTabChange("diffs");
  };

  const queryClient = useQueryClient();
  const getDiff = useAction(api.github.getPrDiff);
  const warmCode = () => {
    if (prNumber === undefined || activeTab === "diffs") return;
    void loadDiffTab().catch(() => undefined);
    void queryClient.prefetchQuery(prDiffQuery(getDiff, repoId, prNumber));
  };

  const nav = (
    <ReviewTabNav
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={onTabChange}
      controlsRef={setCodeControlsSlot}
      warmCode={warmCode}
    />
  );

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col">
      {overview === null ? (
        <div className="shrink-0">
          {placeholder === undefined ? null : (
            <div className="px-4 pt-3 pb-2">{placeholder}</div>
          )}
          {nav}
        </div>
      ) : (
        <ReviewHeader
          repoId={repoId}
          overview={overview}
          refreshing={state.status === "ready" && state.refreshing}
          onRefresh={reload}
          onChanged={reload}
          nav={nav}
        />
      )}

      <div
        className="relative min-h-0 flex-1 overflow-hidden"
        {...slide.container}
      >
        {tabs.filter((tab) => visited.has(tab)).map((tab) => (
          <div
            key={tab}
            {...slide.pane(tab)}
            className={cn(
              "absolute inset-0",
              activeTab !== tab && "invisible",
            )}
            inert={activeTab !== tab}
          >
            {tab === "prs" && pullRequests !== undefined ? (
              <PullRequestsTab
                items={pullRequests.items}
                selectedId={pullRequests.selectedId}
                onSelect={pullRequests.onSelect}
              />
            ) : tab === "diffs" ? (
              <Suspense fallback={<PrOverviewLoading />}>
                <ReviewDiffTab
                  prUrl={prUrl}
                  repoId={repoId}
                  commits={overview?.commits ?? []}
                  commit={codeCommit}
                  onCommitChange={setCodeCommit}
                  controlsSlot={activeTab === "diffs" ? codeControlsSlot : null}
                />
              </Suspense>
            ) : (
              <OverviewGate state={state} reload={reload} initialRow={initialRow}>
                {(ready) =>
                  tab === "summary" ? (
                    <ReviewSummaryTab
                      repoId={repoId}
                      prUrl={prUrl}
                      overview={ready}
                      recapDoc={recapDoc}
                      onChanged={reload}
                    />
                  ) : (
                    <ReviewTimelineTab
                      repoId={repoId}
                      overview={ready}
                      onOpenCommit={openCommit}
                    />
                  )
                }
              </OverviewGate>
            )}
          </div>
        ))}
      </div>
      {overview === null ? null : (
        <div className="absolute right-4 bottom-4 z-20 lg:right-20">
          <PrComposer
            repoId={repoId}
            prNumber={overview.number}
            isOpen={overview.status === "open"}
            onPosted={reload}
          />
        </div>
      )}
    </div>
  );
}

function OverviewGate({
  initialRow,
  state,
  reload,
  children,
}: {
  initialRow?: ReviewRow;
  state: PrOverviewState;
  reload: () => void;
  children: (overview: PrOverview) => ReactNode;
}) {
  if (state.status === "idle") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <IconGitPullRequest className="h-10 w-10 text-muted-foreground/60" />
        <div className="max-w-md space-y-1">
          <p className="text-sm font-medium">No pull request yet</p>
        </div>
      </div>
    );
  }
  if (state.status === "loading") {
    return <PrOverviewLoading row={initialRow} />;
  }
  if (state.status === "error") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <IconAlertTriangle className="h-8 w-8 text-destructive" />
        <p className="text-sm text-destructive">{state.message}</p>
        <Button size="sm" variant="secondary" onClick={reload}>
          Retry
        </Button>
      </div>
    );
  }
  return children(state.overview);
}

function PrOverviewLoading({ row }: { row?: ReviewRow }) {
  const summary = row?.summary;
  return (
    <div aria-busy="true" className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-3">
        {row ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {row.authorLogin && <span>{row.authorLogin}</span>}
            {summary && <span className="break-all">{summary.head} &rarr; {summary.base}</span>}
            <RelativeDateTime at={Date.parse(row.updatedAt)} />
          </div>
        ) : null}
        {summary?.body ? (
          <section className="space-y-2">
            <h2 className="text-xs font-medium text-muted-foreground">Description</h2>
            {summary.truncated ? (
              <p className="whitespace-pre-wrap break-words text-sm">{summary.body}&hellip;</p>
            ) : (
              <Markdown className={MARKDOWN_CLASS}>{summary.body}</Markdown>
            )}
          </section>
        ) : null}
        <div role="status" className="space-y-3 motion-safe:animate-pulse">
          <span className="sr-only">Loading pull request</span>
          <div className="h-3 w-1/3 rounded bg-muted" />
          <div className="h-3 w-3/4 rounded bg-muted" />
          <div className="h-3 w-1/2 rounded bg-muted" />
        </div>
      </div>
    </div>
  );
}
