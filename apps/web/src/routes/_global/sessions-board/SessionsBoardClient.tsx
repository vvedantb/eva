import { useLocalStorage } from "usehooks-ts";
import { QuickTasksAllClient } from "@/routes/_global/quick-tasks/QuickTasksAllClient";
import {
  QUICK_TASK_VIEWS,
  type QuickTaskView,
} from "@/routes/_repo/$owner/$repo/quick-tasks/_utils";

const BOARD_LAYOUT_STORAGE_KEY = "eva:sessions-board-layout";

function isQuickTaskView(value: string): value is QuickTaskView {
  return QUICK_TASK_VIEWS.some((view) => view === value);
}

/**
 * Sessions → Board: the quick tasks of one app (or all apps) by status, as
 * kanban columns or list rows. The app filter is the shared saved one; the
 * layout is saved per device. Cards open the quick task as today.
 */
export function SessionsBoardClient() {
  const [stored, setStored] = useLocalStorage<string>(
    BOARD_LAYOUT_STORAGE_KEY,
    "list",
  );
  return (
    <QuickTasksAllClient
      title="Board"
      layout={{
        view: isQuickTaskView(stored) ? stored : "list",
        onViewChange: setStored,
      }}
    />
  );
}
