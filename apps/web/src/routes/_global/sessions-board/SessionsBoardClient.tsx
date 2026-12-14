import { QuickTasksAllClient } from "@/routes/_global/quick-tasks/QuickTasksAllClient";

/**
 * Sessions → Board: the quick tasks of one app (or all apps) as kanban
 * columns by status. The app filter is the shared saved one. Cards open the
 * quick task as today.
 */
export function SessionsBoardClient() {
  return <QuickTasksAllClient title="Board" kanbanOnly />;
}
