import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_global/docs")({
  beforeLoad: () => {
    throw redirect({ to: "/documents", replace: true });
  },
});
