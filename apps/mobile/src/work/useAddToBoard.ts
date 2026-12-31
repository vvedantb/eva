import { api, type Id } from "@eva/backend";
import { useQuery } from "convex/react";
import { useBoardAction } from "@/work/useBoardAction";

/** Puts a chat's session or project on the Board, or undefined when the viewer cannot. */
export function useAddToBoard({
  sessionId,
  projectId,
}: {
  sessionId: Id<"sessions"> | undefined;
  projectId: Id<"projects"> | undefined;
}): (() => void) | undefined {
  const session = useQuery(api.sessions.get, sessionId ? { id: sessionId } : "skip");
  const project = useQuery(api.projects.get, projectId ? { id: projectId } : "skip");
  const { boardActionOf, runBoardAction } = useBoardAction();
  if (sessionId) {
    return session && boardActionOf(session) === "add"
      ? () => void runBoardAction("add", { kind: "session", id: sessionId })
      : undefined;
  }
  return projectId && project && boardActionOf(project) === "add"
    ? () => void runBoardAction("add", { kind: "project", id: projectId })
    : undefined;
}
