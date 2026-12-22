import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_global/settings/")({
  beforeLoad: () => {
    throw redirect({ to: "/settings/theme", replace: true });
  },
});
