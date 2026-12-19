import { projectTaskPath } from "./repoPath";
import { quickTaskLinkHref } from "./quickTaskSessionPage";

/** Where an old task number opens now: `sessions.legacyTaskPage`. */
export interface LegacyTaskPage {
  sessionNumId: number;
  projectNumId?: number;
}

/** The page an old task number moved to: its project session page, else its session page. */
export function legacyTaskPageHref(
  basePath: string,
  page: LegacyTaskPage,
  sandboxTab?: string,
): string {
  return page.projectNumId !== undefined
    ? projectTaskPath(basePath, page.projectNumId, page.sessionNumId)
    : quickTaskLinkHref(basePath, page.sessionNumId, sandboxTab);
}

/**
 * Whether project P holds a session numbered `numId`: `undefined` while its
 * rows load. Pass every row (live, deleted and locked) so a deleted session
 * still opens.
 */
export function projectHasSession(
  rows: ReadonlyArray<{ numId?: number }> | undefined,
  numId: number,
): boolean | undefined {
  return rows === undefined ? undefined : rows.some((row) => row.numId === numId);
}

/** What `/projects/P/N` shows. */
export type ProjectTaskRoute =
  | { kind: "loading" }
  | { kind: "show" }
  | { kind: "redirect"; href: string }
  | { kind: "notFound" };

/**
 * Whether `/projects/P/N` asks `sessions.legacyTaskPage` about N: only once
 * project P is known not to hold session N.
 */
export function needsLegacyTaskLookup(inProject: boolean | undefined): boolean {
  return inProject === false;
}

/**
 * Resolves `/projects/P/N`. N is a session number: a session of P shows.
 * Otherwise N is read as an old task number and redirects (replace) to the
 * page it moved to, so old links work forever.
 */
export function resolveProjectTaskRoute(args: {
  basePath: string;
  projectNumId: number;
  numId: number;
  inProject: boolean | undefined;
  legacy: LegacyTaskPage | null | undefined;
}): ProjectTaskRoute {
  const { inProject, legacy } = args;
  if (inProject === undefined) return { kind: "loading" };
  if (inProject) return { kind: "show" };
  if (legacy === undefined) return { kind: "loading" };
  if (legacy === null) return { kind: "notFound" };
  if (legacy.projectNumId === args.projectNumId && legacy.sessionNumId === args.numId) {
    return { kind: "notFound" };
  }
  return { kind: "redirect", href: legacyTaskPageHref(args.basePath, legacy) };
}
