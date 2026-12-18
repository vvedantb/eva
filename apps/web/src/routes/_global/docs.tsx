import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old `/docs` links (chat history, docs, logs) open `/documents`. */
export const Route = createFileRoute("/_global/docs")({
  beforeLoad: () => {
    throw redirect({ to: "/documents", replace: true });
  },
});
