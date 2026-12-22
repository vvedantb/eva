import { createFileRoute } from "@tanstack/react-router";
import { SelectCodebase } from "@/lib/components/new-work/SelectCodebase";

export const Route = createFileRoute("/_global/sessions")({
  staticData: { title: "Sessions" },
  component: SelectCodebase,
});
