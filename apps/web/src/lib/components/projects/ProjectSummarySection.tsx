import type { ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import type { ProjectStatus } from "@eva/shared/projectStatus";
import { cn, Markdown } from "@vvedantb/ui";
import { IconArrowUpRight } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { CHAT_MARKDOWN_COMPONENTS } from "@/lib/components/chat/ChatMarkdownLink";
import { sessionSourceViewAllClass } from "@/lib/components/sandbox/SessionSourcePane";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { ProjectProgressBar } from "./ProjectProgressBar";
import { ProjectStageCounts } from "./ProjectStageCounts";

export function ProjectSummarySection({
  projectId,
  status,
  documentsHref,
}: {
  projectId: Id<"projects">;
  status: ProjectStatus | undefined;
  documentsHref: string | undefined;
}) {
  const summaryDoc = useQuery(api.projects.getSummaryDoc, { projectId });
  return (
    <section className="space-y-3">
      <ProjectStageCounts status={status} />
      <ProjectProgressBar status={status} />
      {summaryDoc ? (
        <div className="space-y-2 rounded-surface bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="truncate text-2sm font-medium text-foreground">
              {summaryDoc.title}
            </h2>
            {documentsHref ? (
              <ProjectSummaryDocLink
                docId={summaryDoc._id}
                documentsHref={documentsHref}
              >
                Open
                <IconArrowUpRight size={14} />
              </ProjectSummaryDocLink>
            ) : null}
          </div>
          <Markdown
            className="prose prose-sm dark:prose-invert max-w-none"
            components={CHAT_MARKDOWN_COMPONENTS}
          >
            {summaryDoc.content}
          </Markdown>
        </div>
      ) : null}
    </section>
  );
}

function ProjectSummaryDocLink({
  docId,
  documentsHref,
  className,
  children,
}: {
  docId: Id<"docs">;
  documentsHref: string;
  className?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    // design-check-ignore-next-line — same "View all" chip as SessionSourcePane
    <button
      type="button"
      className={cn(sessionSourceViewAllClass, className)}
      onClick={() =>
        void navigate({
          to: toInternalRepoHref(documentsHref),
          search: (prev) => ({ ...prev, panelItem: docId }),
        })
      }
    >
      {children}
    </button>
  );
}
