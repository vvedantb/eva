import { createFileRoute } from "@tanstack/react-router";
import { QuickTasksAllClient } from "./quick-tasks/QuickTasksAllClient";

export const Route = createFileRoute("/_global/quick-tasks")({
  staticData: { title: "Quick Tasks" },
  component: QuickTasksAllClient,
});
