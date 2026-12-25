import type { Id } from "@eva/backend";
import { ProjectDescription } from "./ProjectDescription";
import { ProjectFieldsPanel } from "./ProjectFieldsPanel";
import { ProjectLedger } from "./ProjectLedger";
import { ProjectProgressChart } from "./ProjectProgressChart";
import { ProjectSummarySection } from "./ProjectSummarySection";

export function ProjectDetailsPane({
  projectId,
  repoId,
  title,
  description,
  documentsHref,
  onOpenTask,
  readOnly,
}: {
  projectId: Id<"projects">;
  repoId: Id<"githubRepos">;
  title: string;
  description: string | undefined;
  documentsHref: string | undefined;
  onOpenTask: (numId: number) => void;
  readOnly: boolean;
}) {
  return (
    <div className="@container h-full min-h-0">
      <div className="h-full overflow-y-auto scrollbar @2xl:grid @2xl:grid-cols-[minmax(0,1fr)_15rem] @2xl:grid-rows-1 @2xl:overflow-hidden">
        <div className="min-w-0 space-y-4 px-4 pt-4 @2xl:overflow-y-auto @2xl:scrollbar @2xl:px-5 @2xl:pb-5 @2xl:pt-5">
          <h1 className="text-lg font-medium text-foreground md:text-xl">
            {title}
          </h1>
          <ProjectDescription
            description={description}
            projectId={projectId}
            className="px-0 pt-0 pb-0"
            clamp={false}
            readOnly={readOnly}
          />
          <ProjectLedger
            projectId={projectId}
            repoId={repoId}
            onOpenTask={onOpenTask}
          />
          <ProjectProgressChart projectId={projectId} onOpenTask={onOpenTask} />
          <ProjectSummarySection
            projectId={projectId}
            documentsHref={documentsHref}
          />
        </div>
        <div className="mt-6 px-4 pb-4 @2xl:mt-0 @2xl:overflow-y-auto @2xl:scrollbar @2xl:pb-5 @2xl:pt-5">
          <ProjectFieldsPanel projectId={projectId} />
        </div>
      </div>
    </div>
  );
}
