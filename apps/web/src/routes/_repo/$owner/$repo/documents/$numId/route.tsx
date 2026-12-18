import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_repo/$owner/$repo/documents/$numId")({
  staticData: { title: "Documents" },
  component: () => <Outlet />,
});
