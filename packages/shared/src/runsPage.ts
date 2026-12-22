import { api, type Id } from "@eva/backend";
import { usePaginatedQuery } from "convex-helpers/react/cache/hooks";
import type { FunctionReturnType } from "convex/server";
import { labelFor } from "./usageLogs";

export const RUNS_PAGE_SIZE = 25;

export type RunGroups = FunctionReturnType<typeof api.logs.runGroups>;

export type RunGroupRef = { kind: "project"; projectId: Id<"projects"> } | { kind: "type"; entityType: string };

export interface RunGroupEntry {
  key: string;
  ref: RunGroupRef;
  title: string;
  costUsd: number;
  completions: number;
}

/** The Stats Runs sidebar: a "Projects" section, then "Not in a project", each spend-desc as the server sends them. */
export function runGroupSections(groups: RunGroups): Array<{ title: string; entries: RunGroupEntry[] }> {
  const projects = groups.projects.map((project) => ({
    key: `project:${project.projectId}`,
    ref: { kind: "project" as const, projectId: project.projectId },
    title: project.title,
    costUsd: project.costUsd,
    completions: project.completions,
  }));
  const types = groups.types.map((type) => ({
    key: `type:${type.entityType}`,
    ref: { kind: "type" as const, entityType: type.entityType },
    title: labelFor(type.entityType),
    costUsd: type.costUsd,
    completions: type.completions,
  }));
  return [
    { title: "Projects", entries: projects },
    { title: "Not in a project", entries: types },
  ].filter((section) => section.entries.length > 0);
}

/** The group named by `key` (`?group=`), else the one with the most spend. */
export function pickRunGroup(entries: RunGroupEntry[], key: string | null): RunGroupEntry | undefined {
  return (
    entries.find((entry) => entry.key === key) ??
    entries.reduce<RunGroupEntry | undefined>((top, entry) => (top === undefined || entry.costUsd > top.costUsd ? entry : top), undefined)
  );
}

/** One group's runs, newest first, `RUNS_PAGE_SIZE` at a time; search runs on the server. */
export function useRunsPage(args: {
  repoIds: Id<"githubRepos">[];
  startTime: number | undefined;
  group: RunGroupRef;
  search: string;
}) {
  return usePaginatedQuery(api.logs.runsPage, args, { initialNumItems: RUNS_PAGE_SIZE });
}
