import { createFileRoute } from "@tanstack/react-router";
import { StatsClient } from "./stats/StatsClient";

export const Route = createFileRoute("/_global/stats")({
  staticData: { title: "Stats" },
  component: StatsClient,
});
