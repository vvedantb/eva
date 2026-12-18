import { createFileRoute } from "@tanstack/react-router";
import { NewWorkEmptyState } from "@/lib/components/new-work/NewWorkEmptyState";

export const Route = createFileRoute("/_global/sessions")({
  staticData: { title: "Sessions" },
  component: NewWorkEmptyState,
});
