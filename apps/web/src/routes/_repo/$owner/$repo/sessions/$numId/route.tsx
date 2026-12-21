import { createFileRoute } from "@tanstack/react-router";
import { prefetchSession } from "../_utils/prefetchSession";

export const Route = createFileRoute("/_repo/$owner/$repo/sessions/$numId")({
  loader: ({ params }) => {
    void prefetchSession(params).catch(() => undefined);
  },
  component: () => null,
});
