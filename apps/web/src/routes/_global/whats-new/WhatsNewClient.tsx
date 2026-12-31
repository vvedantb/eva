import { useChangelog, type ChangelogEntry } from "@eva/shared/changelog";
import {
  Button,
  cn,
  CenteredSpinner,
  tokenTransition,
  staggerDelay,
  Markdown,
  EmptyState,
} from "@vvedantb/ui";
import { m } from "motion/react";
import { IconSparkles } from "@vvedantb/ui/icons";
import dayjs from "dayjs";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { ReportVideo } from "@/lib/components/ReportVideo";

export function WhatsNewClient() {
  const { entries, loadingMore, showOlder } = useChangelog();

  return (
    <PageWrapper title="What's New">
      {entries === undefined ? (
        <CenteredSpinner label="Loading updates" />
      ) : entries.length === 0 ? (
        <EmptyState.Root>
          <EmptyState.Icon icon={IconSparkles} size={24} />
          <EmptyState.Title>Nothing new yet</EmptyState.Title>
        </EmptyState.Root>
      ) : (
        <ol className="relative space-y-4 border-l border-border pl-6 sm:pl-8">
          {entries.map((entry, index) => (
            <m.li
              key={entry.id}
              className="relative"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                ...tokenTransition.base,
                delay: staggerDelay(index),
              }}
            >
              <span
                className={cn(
                  "absolute -left-6 top-4 size-2 rounded-full ring-4 ring-background sm:-left-8",
                  index === 0 ? "bg-primary" : "bg-border",
                )}
                aria-hidden
              />
              <article className="rounded-surface bg-card">
                <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                  <h2 className="text-sm font-medium">
                    Week of {dayjs(entry.publishedAt).format("MMM D, YYYY")}
                  </h2>
                  {index === 0 ? (
                    <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-3xs font-medium text-primary">
                      Latest
                    </span>
                  ) : null}
                </header>
                {entry.feedback ? (
                  <ChangelogFeedbackSummary feedback={entry.feedback} />
                ) : null}
                <div className="px-4 py-3">
                  {entry.videoUrl ? (
                    <ReportVideo url={entry.videoUrl} className="mb-3" />
                  ) : null}
                  <Markdown className="text-sm">{entry.content}</Markdown>
                </div>
              </article>
            </m.li>
          ))}
          {showOlder || loadingMore ? (
            <li>
              <Button variant="outline" disabled={loadingMore} onClick={showOlder}>
                {loadingMore ? "Loading updates…" : "Show older updates"}
              </Button>
            </li>
          ) : null}
        </ol>
      )}
    </PageWrapper>
  );
}

type ChangelogFeedback = NonNullable<ChangelogEntry["feedback"]>;

function ChangelogFeedbackSummary({
  feedback,
}: {
  feedback: ChangelogFeedback;
}) {
  const { topPick, email } = feedback;
  return (
    <div className="mx-4 mt-3 rounded-surface bg-surface-secondary px-3 py-2 text-xs text-muted-foreground">
      <p className="mb-1 font-medium text-foreground">
        Email feedback{" "}
        <span className="font-normal text-muted-foreground">· admins only</span>
      </p>
      <p className="tabular-nums">
        Top pick “{topPick.title}”: 👍 {topPick.up} · 👎 {topPick.down}
      </p>
      <p className="tabular-nums">
        Whole email: 😍 {email.love} · 🙂 {email.ok} · 😐 {email.meh}
      </p>
    </div>
  );
}
