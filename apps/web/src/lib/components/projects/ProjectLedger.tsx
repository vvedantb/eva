import { useState } from "react";
import type { Id } from "@eva/backend";
import { compactRelativeTime } from "@eva/shared/dates";
import {
  notStartedLabel,
  PROJECT_LEDGER_CLOCK_MS,
} from "@eva/shared/projectLedger";
import { IconCircle, IconCircleDot } from "@tabler/icons-react";
import { Markdown } from "@vvedantb/ui";
import { useQuantizedNow } from "@/lib/hooks/useQuantizedNow";
import { LedgerEventRow, LedgerFold } from "./_components/LedgerEventRow";
import { LedgerRow } from "./_components/LedgerRow";
import { LedgerTaskRow } from "./_components/LedgerTaskRow";
import { ProjectEstimateBar } from "./ProjectEstimateBar";
import { projectTaskDisplayStatusConfig } from "./ProjectPhaseBadge";
import { ProjectStageCounts } from "./ProjectStageCounts";
import { useProjectLedger } from "./useProjectStatus";

const SECTION_LABEL_CLASS = "text-xs font-medium text-muted-foreground";

export function ProjectLedger({
  projectId,
  repoId,
  onOpenTask,
}: {
  projectId: Id<"projects">;
  repoId: Id<"githubRepos">;
  onOpenTask: (numId: number) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const clock = useQuantizedNow(PROJECT_LEDGER_CLOCK_MS);
  const ledger = useProjectLedger(projectId, repoId, { showAll, now: clock });
  if (!ledger) return null;
  const { bar, history, now, tasks } = ledger;
  const hasTasks = tasks.active.length + tasks.notStarted.length > 0;
  if (!now && !hasTasks && history.days.length === 0 && history.hiddenCount === 0) {
    return null;
  }

  return (
    <div className="space-y-5">
      <ProjectEstimateBar bar={bar} />
      <section aria-label="Project ledger">
        {history.hiddenCount > 0 ? (
          <LedgerRow>
            {/* design-check-ignore-next-line — a text toggle on the timeline; Button would force control height and padding */}
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className="text-xs leading-5 text-muted-foreground hover:text-foreground"
            >
              {showAll ? "Show less" : `Show all (${history.hiddenCount} more)`}
            </button>
          </LedgerRow>
        ) : null}
        {history.days.map(({ day, events }) => (
          <section key={day} aria-label={day}>
            <LedgerRow>
              <h3 className={`leading-5 ${SECTION_LABEL_CLASS}`}>{day}</h3>
            </LedgerRow>
            {events.map((event) => (
              <LedgerEventRow
                key={event.key}
                event={event}
                onOpenTask={onOpenTask}
              />
            ))}
          </section>
        ))}
        {now || hasTasks ? (
          <LedgerRow
            className="pt-2"
            time={<span className="font-medium text-status-done">Now</span>}
            mark={
              <IconCircleDot size={14} className="text-status-done" aria-hidden />
            }
          >
            {now ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-pretty text-sm font-medium leading-5 text-foreground">
                    {now.headline}
                  </h2>
                  <span className="shrink-0 text-2xs leading-5 tabular-nums text-muted-foreground">
                    {compactRelativeTime(now.updatedAt)}
                  </span>
                </div>
                <Markdown className="prose prose-sm mt-1.5 max-w-none dark:prose-invert">
                  {now.now}
                </Markdown>
              </>
            ) : (
              <ProjectStageCounts status={ledger.counts} className="min-h-5" />
            )}
          </LedgerRow>
        ) : null}
        {now && hasTasks ? (
          <LedgerRow className="pt-1">
            <div className="flex flex-wrap items-center gap-x-3 leading-5">
              <h3 className={SECTION_LABEL_CLASS}>Tasks</h3>
              <ProjectStageCounts status={ledger.counts} />
            </div>
          </LedgerRow>
        ) : null}
        {tasks.active.map(({ row, view }) => {
          const { icon: StatusIcon, text, label } =
            projectTaskDisplayStatusConfig[view.displayStatus];
          return (
            <LedgerRow
              key={row._id}
              className="items-center pb-0"
              mark={<StatusIcon size={14} className={text} aria-label={label} />}
            >
              <LedgerTaskRow task={row} onOpenTask={onOpenTask} />
            </LedgerRow>
          );
        })}
        {tasks.notStarted.length > 0 ? (
          <LedgerRow
            className="pt-1"
            mark={
              <IconCircle size={14} className="text-muted-foreground" aria-hidden />
            }
          >
            <LedgerFold title={notStartedLabel(tasks.notStarted.length)}>
              {tasks.notStarted.map(({ row }) => (
                <LedgerTaskRow key={row._id} task={row} onOpenTask={onOpenTask} />
              ))}
            </LedgerFold>
          </LedgerRow>
        ) : null}
        {now && now.upNext.length > 0 ? (
          <LedgerRow className="pt-2">
            <h3 className={`leading-5 ${SECTION_LABEL_CLASS}`}>Up next</h3>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-2sm text-foreground marker:text-muted-foreground">
              {now.upNext.map((item) => (
                <li key={item} className="text-pretty">
                  {item}
                </li>
              ))}
            </ul>
          </LedgerRow>
        ) : null}
      </section>
    </div>
  );
}
