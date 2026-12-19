import { useQuery } from "convex-helpers/react/cache/hooks";
import { useRouterState } from "@tanstack/react-router";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import type { FunctionArgs } from "convex/server";
import {
  parseRouteNumId,
  replaceRouteIdSegment,
  resolveEntity,
  type LegacyRedirect,
} from "@/lib/numId";

type RepoEntityType = FunctionArgs<
  typeof api.legacyIds.resolveNumId
>["entityType"];

function useLegacyRedirect(
  param: string | undefined,
  repoId: Id<"githubRepos">,
  entityType: RepoEntityType,
): LegacyRedirect {
  const legacyDocId =
    param !== undefined && parseRouteNumId(param) === null ? param : undefined;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const numId = useQuery(
    api.legacyIds.resolveNumId,
    legacyDocId !== undefined
      ? { repoId, entityType, docId: legacyDocId }
      : "skip",
  );

  if (legacyDocId === undefined) return { kind: "none" };
  if (numId === undefined) return { kind: "loading" };
  if (numId === null) return { kind: "not-found" };
  return {
    kind: "redirect",
    to: replaceRouteIdSegment(pathname, legacyDocId, numId),
  };
}

export function useSessionByNumId(
  param: string | undefined,
  repoId: Id<"githubRepos">,
) {
  const parsedNumId = param !== undefined ? parseRouteNumId(param) : null;
  const legacy = useLegacyRedirect(param, repoId, "sessions");
  const session = useQuery(
    api.sessions.getByNumId,
    parsedNumId !== null ? { repoId, numId: parsedNumId } : "skip",
  );
  return resolveEntity(param, session, legacy);
}

export function useProjectByNumId(
  param: string | undefined,
  repoId: Id<"githubRepos">,
) {
  const parsedNumId = param !== undefined ? parseRouteNumId(param) : null;
  const legacy = useLegacyRedirect(param, repoId, "projects");
  const project = useQuery(
    api.projects.getByNumId,
    parsedNumId !== null ? { repoId, numId: parsedNumId } : "skip",
  );
  return resolveEntity(param, project, legacy);
}

/**
 * An old project task link that names the task by its document id: the path
 * with its old task number, which `/projects/P/N` then redirects through
 * `sessions.legacyTaskPage`. Null when the param is already a number.
 */
export function useProjectTaskDocIdRedirect(
  param: string | undefined,
  repoId: Id<"githubRepos">,
): string | null {
  const legacy = useLegacyRedirect(param, repoId, "agentTasks");
  return legacy.kind === "redirect" ? legacy.to : null;
}

export function useDocByNumId(
  param: string | undefined,
  repoId: Id<"githubRepos">,
) {
  const parsedNumId = param !== undefined ? parseRouteNumId(param) : null;
  const legacy = useLegacyRedirect(param, repoId, "docs");
  const doc = useQuery(
    api.docs.getByNumId,
    parsedNumId !== null ? { repoId, numId: parsedNumId } : "skip",
  );
  return resolveEntity(param, doc, legacy);
}

export function useAutomationByNumId(
  param: string | undefined,
  repoId: Id<"githubRepos">,
) {
  const parsedNumId = param !== undefined ? parseRouteNumId(param) : null;
  const legacy = useLegacyRedirect(param, repoId, "automations");
  const automation = useQuery(
    api.automations.getByNumId,
    parsedNumId !== null ? { repoId, numId: parsedNumId } : "skip",
  );
  return resolveEntity(param, automation, legacy);
}
