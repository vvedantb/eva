import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { SessionRepoBadges } from "@/routes/_repo/$owner/$repo/sessions/_components/SessionRepoBadges";

export function TaskRepoBadges({ sessionId }: { sessionId: Id<"sessions"> }) {
  const repos = useQuery(api.sessions.listRepos, { sessionId });
  if (!repos || repos.length <= 1) return null;
  return (
    <div className="mt-2 flex">
      <SessionRepoBadges sessionId={sessionId} />
    </div>
  );
}
