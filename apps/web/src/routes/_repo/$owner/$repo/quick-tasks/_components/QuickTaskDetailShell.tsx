import { type ReactNode } from "react";
import { ChatHeaderRow } from "@/lib/components/ChatPageWrapper";
import { usePageTitleSync } from "@/lib/contexts/PageTitleContext";
import { useQuickTaskNeighbors } from "../_utils/useQuickTaskNeighbors";
import type { TaskDetailTab } from "@/lib/components/tasks/_components/task-detail-constants";
import type { TaskRouteSandboxTab } from "@/lib/search-params";
import {
  QuickTaskHeaderActionsSlotProvider,
  QuickTaskHeaderTitleSlot,
} from "@/lib/components/quick-tasks/QuickTaskHeaderActionsSlot";
import { QuickTaskBreadcrumb } from "./QuickTaskBreadcrumb";
import { QuickTaskDetailHeaderActions } from "./QuickTaskDetailHeaderActions";
import { useEntityDocumentTitle } from "@/lib/hooks/useDocumentTitle";

interface QuickTaskDetailShellProps {
  taskId: string;
  taskNumId: number | undefined;
  detailTab: TaskDetailTab;
  navSurface: "detail" | "sandbox";
  sandboxTab?: TaskRouteSandboxTab;
  children: ReactNode;
}

/** Shared page chrome for quick task detail and sandbox routes. */
export function QuickTaskDetailShell({
  taskId,
  taskNumId,
  navSurface,
  sandboxTab,
  children,
}: QuickTaskDetailShellProps) {
  const {
    tasks,
    selectedTask,
    prevTaskId,
    nextTaskId,
    handleNavigatePrev,
    handleNavigateNext,
    handleBack,
  } = useQuickTaskNeighbors({ taskId, navSurface, sandboxTab });

  useEntityDocumentTitle(selectedTask?.title);
  const breadcrumb = (
    <QuickTaskBreadcrumb
      onBack={handleBack}
      taskId={taskId}
      tasks={tasks ?? []}
      taskNumId={selectedTask?.numId ?? taskNumId}
    />
  );
  usePageTitleSync(breadcrumb);

  return (
    <QuickTaskHeaderActionsSlotProvider>
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
        <ChatHeaderRow
          left={breadcrumb}
          center={<QuickTaskHeaderTitleSlot />}
          right={
            <QuickTaskDetailHeaderActions
              prevTaskId={prevTaskId ?? undefined}
              nextTaskId={nextTaskId ?? undefined}
              onNavigatePrev={handleNavigatePrev}
              onNavigateNext={handleNavigateNext}
            />
          }
        />
        <div
          className={
            navSurface === "detail"
              ? "relative flex min-w-0 flex-1 min-h-0 flex-col overflow-hidden p-3 pt-0"
              : "relative flex min-w-0 flex-1 min-h-0 flex-col overflow-hidden"
          }
        >
          <div
            className={
              navSurface === "detail"
                ? "mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col overflow-hidden"
                : "flex min-h-0 w-full flex-1 flex-col overflow-hidden"
            }
          >
            {children}
          </div>
        </div>
      </div>
    </QuickTaskHeaderActionsSlotProvider>
  );
}
