import { createFileRoute } from "@tanstack/react-router";
import { ComputersClient } from "@/lib/components/computers/ComputersClient";

export const Route = createFileRoute("/_global/settings/computers")({
  staticData: { title: "Settings" },
  component: ComputersClient,
});
