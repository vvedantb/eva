import { v } from "convex/values";
import { authQuery } from "./functions";
import {
  gatherAccessibleRepos,
  repoBasePath,
  repoDisplayLabel,
} from "./_githubRepos/helpers";
import {
  archivedProjectIds,
  filterActiveEntities,
  filterLiveTasks,
  filterUnarchived,
  isEntityDeleted,
} from "./numId";
import { isSessionArchived } from "./_sessions/archive";
import { isStandaloneSession } from "./_sessions/owner";
import { isSomeoneElsesOffBoard } from "@eva/shared/sessionBoard";
import { isSomeoneElsesPersonal } from "./_sessions/personal";
import { pagedReader, SMALL_SET_LIMIT } from "./_shared/readLimits";
import { entityHref } from "@eva/shared";
import { taskHref } from "./_agentTasks/taskHref";
import { isProjectSession } from "./_sessions/record";
import { takeMatching } from "./_shared/takeMatching";
import { isSimpleViewPartOn } from "@eva/shared/simpleView";
import type { Doc } from "./_generated/dataModel";
import { resolveExperimentalFlags } from "./_auth/experimentalFlags";

const DEFAULT_LIMIT = 40;
const PER_REPO_TAKE = 200;

const spotlightTypeValidator = v.union(
  v.literal("page"),
  v.literal("repo"),
  v.literal("team"),
  v.literal("project"),
  v.literal("task"),
  v.literal("session"),
  v.literal("doc"),
  v.literal("automation"),
  v.literal("artifact"),
  v.literal("pr"),
  v.literal("draft"),
);

const spotlightHitValidator = v.object({
  type: spotlightTypeValidator,
  title: v.string(),
  subtitle: v.string(),
  href: v.string(),
});

type SpotlightHit = {
  type:
    | "page"
    | "repo"
    | "team"
    | "project"
    | "task"
    | "session"
    | "doc"
    | "automation"
    | "artifact"
    | "pr"
    | "draft";
  title: string;
  subtitle: string;
  href: string;
  rank: number;
};

const GLOBAL_PAGES: Array<{ title: string; href: string; keywords: string }> = [
  { title: "Home", href: "/home", keywords: "home dashboard" },
  { title: "Inbox", href: "/inbox", keywords: "inbox notifications" },
  { title: "Sessions", href: "/sessions", keywords: "sessions" },
  { title: "Board", href: "/board", keywords: "board kanban work sessions projects" },
  { title: "Artifacts", href: "/artifacts", keywords: "artifacts html" },
  { title: "Teams", href: "/teams", keywords: "teams" },
];

const REPO_PAGES: Array<{ title: string; path: string; keywords: string }> = [
  { title: "Projects", path: "/projects", keywords: "projects ship build" },
  {
    title: "Quick Tasks",
    path: "/quick-tasks",
    keywords: "quick tasks fix",
  },
  { title: "Sessions", path: "/sessions", keywords: "sessions" },
  { title: "Documents", path: "/documents", keywords: "documents docs prd" },
  { title: "Reviews", path: "/reviews", keywords: "reviews pull requests" },
  {
    title: "Testing Arena",
    path: "/testing-arena",
    keywords: "testing arena tests",
  },
  {
    title: "Automations",
    path: "/automations",
    keywords: "automations cron",
  },
  { title: "Stats", path: "/stats", keywords: "stats analytics" },
  {
    title: "Settings",
    path: "/settings/config",
    keywords: "settings config",
  },
  { title: "Drafts", path: "/drafts", keywords: "drafts" },
  { title: "Designs", path: "/designs", keywords: "designs" },
];

function normalizeQuery(raw: string): string {
  return raw.trim().toLowerCase();
}

function matchesQuery(haystack: string, query: string): boolean {
  if (query.length === 0) return true;
  return haystack.toLowerCase().includes(query);
}

function rankMatch(title: string, query: string): number {
  if (query.length === 0) return 50;
  const lower = title.toLowerCase();
  if (lower === query) return 0;
  if (lower.startsWith(query)) return 10;
  const idx = lower.indexOf(query);
  if (idx >= 0) return 20 + idx;
  return 100;
}

function prNumberFromUrl(prUrl: string): number | null {
  const match = /\/pull\/(\d+)\/?$/.exec(prUrl);
  const digits = match?.[1];
  if (digits === undefined) return null;
  const parsed = Number(digits);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function pushHit(hits: SpotlightHit[], hit: SpotlightHit, limit: number) {
  if (hits.length >= limit * 3) return;
  hits.push(hit);
}

function pushPrHit(
  hits: SpotlightHit[],
  row: { title: string; prUrl?: string },
  options: { base: string; label: string; query: string; limit: number },
) {
  if (row.prUrl === undefined) return;
  const prNumber = prNumberFromUrl(row.prUrl);
  if (prNumber === null) return;
  const title = `#${prNumber} ${row.title}`;
  if (!matchesQuery(title, options.query)) return;
  pushHit(
    hits,
    {
      type: "pr",
      title,
      subtitle: options.label,
      href: `${options.base}/reviews/${prNumber}`,
      rank: rankMatch(title, options.query) + 25,
    },
    options.limit,
  );
}

function isTeamDoc(team: Doc<"teams"> | null): team is Doc<"teams"> {
  return team !== null;
}

/**
 * Cross-repo/team spotlight: titles/names the caller can open.
 * Empty query → global pages + repos/teams. Non-empty → also entity titles.
 */
export const search = authQuery({
  args: {
    query: v.string(),
    limit: v.optional(v.number()),
  },
  returns: v.array(spotlightHitValidator),
  handler: async (ctx, args) => {
    const limit =
      args.limit !== undefined && args.limit > 0
        ? Math.min(args.limit, 80)
        : DEFAULT_LIMIT;
    const query = normalizeQuery(args.query);
    const hits: SpotlightHit[] = [];
    const [user, memberships, repos] = await Promise.all([
      ctx.db.get(ctx.userId),
      ctx.db
        .query("teamMembers")
        .withIndex("by_user", (q) => q.eq("userId", ctx.userId))
        .take(SMALL_SET_LIMIT),
      gatherAccessibleRepos(ctx.db, ctx.userId, false),
    ]);
    const simpleNavigation = isSimpleViewPartOn(
      resolveExperimentalFlags(user),
      "navigation",
    );

    for (const page of GLOBAL_PAGES) {
      const haystack = `${page.title} ${page.keywords}`;
      if (!matchesQuery(haystack, query)) continue;
      pushHit(
        hits,
        {
          type: "page",
          title: page.title,
          subtitle: "App",
          href: page.href,
          rank: rankMatch(page.title, query),
        },
        limit,
      );
    }

    const teams = (
      await Promise.all(memberships.map((m) => ctx.db.get(m.teamId)))
    ).filter(isTeamDoc);

    for (const team of teams) {
      if (!matchesQuery(team.name, query)) continue;
      pushHit(
        hits,
        {
          type: "team",
          title: team.name,
          subtitle: "Team",
          href: `/teams/${team._id}`,
          rank: rankMatch(team.name, query),
        },
        limit,
      );
    }

    let repoPagesAdded = 0;

    for (const repo of repos) {
      const label = repoDisplayLabel(repo);
      const base = repoBasePath(repo);
      const repoHaystack = `${label} ${repo.owner} ${repo.name} ${repo.rootDirectory ?? ""}`;
      if (matchesQuery(repoHaystack, query)) {
        pushHit(
          hits,
          {
            type: "repo",
            title: label,
            subtitle: `${repo.owner}/${repo.name}`,
            href: base,
            rank: rankMatch(label, query),
          },
          limit,
        );
      }

      if (query.length > 0 && repoPagesAdded < 8) {
        for (const page of REPO_PAGES) {
          if (simpleNavigation && page.path === "/reviews") continue;
          if (simpleNavigation && page.path === "/automations") continue;
          const pagePath =
            simpleNavigation && page.path === "/settings/config"
              ? "/settings/skills"
              : page.path;
          if (repoPagesAdded >= 8) break;
          if (!matchesQuery(`${page.title} ${page.keywords}`, query)) continue;
          pushHit(
            hits,
            {
              type: "page",
              title: page.title,
              subtitle: label,
              href: `${base}${pagePath}`,
              rank: rankMatch(page.title, query) + 5,
            },
            limit,
          );
          repoPagesAdded += 1;
        }
      }
    }

    if (query.length > 0) {
      const teamNameById = new Map(
        teams.map((team) => [String(team._id), team.name]),
      );
      const artifactsByTeam = await Promise.all(
        memberships.map((membership) =>
          ctx.db
            .query("artifacts")
            .withIndex("by_team", (q) =>
              q.eq("boundTeamId", membership.teamId),
            )
            .take(PER_REPO_TAKE),
        ),
      );
      for (const artifacts of artifactsByTeam) {
        for (const artifact of artifacts) {
          if (!matchesQuery(artifact.name, query)) continue;
          pushHit(
            hits,
            {
              type: "artifact",
              title: artifact.name,
              subtitle:
                teamNameById.get(String(artifact.boundTeamId)) ?? "Artifact",
              href: `/artifacts/${artifact._id}`,
              rank: rankMatch(artifact.name, query) + 15,
            },
            limit,
          );
        }
      }
    }

    if (query.length > 0) {
      await Promise.all(
        repos.map(async (repo) => {
          const label = repoDisplayLabel(repo);
          const base = repoBasePath(repo);

          const [projects, sessions, tasks, docs, automations, archived] =
            await Promise.all([
              ctx.db
                .query("projects")
                .withIndex("by_repo", (q) => q.eq("repoId", repo._id))
                .take(PER_REPO_TAKE),
              takeMatching(
                (cursor, numItems) =>
                  pagedReader(ctx.db)
                    .query("sessions")
                    .withIndex("by_repo", (q) => q.eq("repoId", repo._id))
                    .paginate({ cursor, numItems }),
                (session) =>
                  isStandaloneSession(session) &&
                  !isSomeoneElsesPersonal(session, ctx.userId),
                PER_REPO_TAKE,
              ),
              takeMatching(
                (cursor, numItems) =>
                  pagedReader(ctx.db)
                    .query("sessions")
                    .withIndex("by_repo", (q) => q.eq("repoId", repo._id))
                    .paginate({ cursor, numItems }),
                isProjectSession,
                PER_REPO_TAKE,
              ),
              ctx.db
                .query("docs")
                .withIndex("by_repo", (q) => q.eq("repoId", repo._id))
                .take(PER_REPO_TAKE),
              ctx.db
                .query("automations")
                .withIndex("by_repo", (q) => q.eq("repoId", repo._id))
                .take(PER_REPO_TAKE),
              archivedProjectIds(ctx.db, repo._id),
            ]);

          for (const project of filterUnarchived(projects)) {
            if (project.numId === undefined) continue;
            if (isSomeoneElsesOffBoard(project, ctx.userId)) continue;
            if (!matchesQuery(project.title, query)) continue;
            pushHit(
              hits,
              {
                type: "project",
                title: project.title,
                subtitle: label,
                href: entityHref("project", repo, project.numId),
                rank: rankMatch(project.title, query) + 20,
              },
              limit,
            );
          }

          const work = [...sessions, ...tasks];
          const drafts = work.filter((row) => row.workStatus === "draft");
          for (const draft of filterActiveEntities(drafts)) {
            const draftTitle = draft.title || "Untitled draft";
            if (!matchesQuery(draftTitle, query)) continue;
            pushHit(
              hits,
              {
                type: "draft",
                title: draftTitle,
                subtitle: label,
                href: `${base}/drafts`,
                rank: rankMatch(draftTitle, query) + 20,
              },
              limit,
            );
          }
          const live = filterActiveEntities(work.filter((row) => row.workStatus !== "draft"));
          for (const session of live) {
            if (isProjectSession(session) || isSessionArchived(session)) continue;
            pushPrHit(hits, session, { base, label, query, limit });
            if (session.numId === undefined) continue;
            if (!matchesQuery(session.title, query)) continue;
            pushHit(
              hits,
              {
                type: "session",
                title: session.title,
                subtitle: label,
                href: entityHref("session", repo, session.numId),
                rank: rankMatch(session.title, query) + 20,
              },
              limit,
            );
          }

          const projectSessions = live.filter((row) => isProjectSession(row));
          for (const task of filterLiveTasks(projectSessions, archived)) {
            pushPrHit(hits, task, { base, label, query, limit });
            if (task.numId === undefined) continue;
            if (!matchesQuery(task.title, query)) continue;
            pushHit(
              hits,
              {
                type: "task",
                title: task.title,
                subtitle: label,
                href: await taskHref(ctx.db, repo, task),
                rank: rankMatch(task.title, query) + 20,
              },
              limit,
            );
          }

          for (const doc of docs) {
            if (isEntityDeleted(doc)) continue;
            if (doc.numId === undefined) continue;
            if (!matchesQuery(doc.title, query)) continue;
            pushHit(
              hits,
              {
                type: "doc",
                title: doc.title,
                subtitle: label,
                href: `${base}/documents/${doc.numId}/content`,
                rank: rankMatch(doc.title, query) + 20,
              },
              limit,
            );
          }

          if (!simpleNavigation) {
            for (const automation of filterActiveEntities(automations)) {
              if (automation.numId === undefined) continue;
              if (!matchesQuery(automation.title, query)) continue;
              pushHit(
                hits,
                {
                  type: "automation",
                  title: automation.title,
                  subtitle: label,
                  href: `${base}/automations/${automation.numId}`,
                  rank: rankMatch(automation.title, query) + 20,
                },
                limit,
              );
            }
          }
        }),
      );
    }

    hits.sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));

    return hits.slice(0, limit).map(({ type, title, subtitle, href }) => ({
      type,
      title,
      subtitle,
      href,
    }));
  },
});
