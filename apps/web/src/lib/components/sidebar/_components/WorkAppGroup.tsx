import { workItemSandbox } from "@eva/shared";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import type { WorkApp, WorkRow } from "@eva/shared/workRows";
import { useState } from "react";
import { CountPop, countLabel } from "@vvedantb/ui";
import { IconPlus } from "@tabler/icons-react";
import { useNewWork } from "@/lib/components/new-work/useNewWork";
import {
  RepoSectionGroup,
  RepoSectionGroupAction,
} from "@/lib/components/sidebar/_components/RepoSectionGroup";
import { SessionListShowMore } from "@/lib/components/sidebar/_components/SessionListShowMore";
import {
  isWorkRowOpen,
  WorkRows,
  type WorkRowActions,
} from "@/lib/components/sidebar/_components/WorkRows";
import { previewSessions } from "@/lib/components/sidebar/_utils/sessionListPreview";
import { repoDisplayLabel } from "@/lib/utils/repoGrouping";

/** One app of the Work sidebar grouped by app: its projects, then its sessions, the first few of each until "Show more". */
export function WorkAppGroup({
  repo,
  projects,
  sessions,
  previewCount,
  open,
  onOpenChange,
  ...actions
}: WorkRowActions & {
  repo: WorkApp;
  projects: WorkRow[];
  sessions: WorkRow[];
  previewCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const newWork = useNewWork();
  const [expanded, setExpanded] = useState(false);
  const simpleNavigation = useSimpleViewPart("navigation");
  const label = repoDisplayLabel(repo);
  const rows = [...projects, ...sessions];
  const awakeCount = rows.filter(
    (row) => workItemSandbox(row) === "active",
  ).length;
  const preview = {
    expanded,
    selectedId:
      rows.find((row) => isWorkRowOpen(row, actions.pathname))?._id ?? null,
    limit: previewCount,
  };
  const projectPreview = previewSessions(projects, preview);
  const sessionPreview = previewSessions(sessions, preview);

  return (
    <RepoSectionGroup
      repos={[repo]}
      label={label}
      open={open}
      onOpenChange={onOpenChange}
      badge={
        <CountPop
          label={simpleNavigation ? null : countLabel(awakeCount)}
          className="inline-flex shrink-0 items-center gap-1 rounded-control px-1.5 py-0"
        >
          <span className="size-1.5 rounded-full bg-success" />
          <span className="text-2xs font-medium tabular-nums text-muted-foreground">
            {awakeCount}
          </span>
        </CountPop>
      }
      action={
        <RepoSectionGroupAction
          label={`New session in ${label}`}
          icon={IconPlus}
          onClick={() => {
            newWork.open({ repoId: repo._id });
            actions.onNavigate?.();
          }}
        />
      }
    >
      {rows.length === 0 ? (
        <p className="px-2.5 py-3 text-center text-xs font-medium text-foreground">
          No work yet
        </p>
      ) : (
        <>
          <WorkRows
            {...actions}
            layoutId={`work-${repo._id}`}
            rows={[...projectPreview.visible, ...sessionPreview.visible]}
          />
          {projectPreview.hasOverflow || sessionPreview.hasOverflow ? (
            <SessionListShowMore
              expanded={expanded}
              hiddenCount={
                projectPreview.hiddenCount + sessionPreview.hiddenCount
              }
              onToggle={() => setExpanded((prev) => !prev)}
            />
          ) : null}
        </>
      )}
    </RepoSectionGroup>
  );
}
