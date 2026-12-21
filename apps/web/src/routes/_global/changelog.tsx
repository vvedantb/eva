import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_global/changelog")({
  beforeLoad: () => {
    throw redirect({ to: "/whats-new", replace: true });
  },
});
