import {
  CHAT_LOG_ENTRY_KINDS,
  FEEDBACK_AUTHORS,
  FEEDBACK_SENTIMENTS,
} from "@eva/backend";
import {
  PROJECT_SORT_FIELDS,
  PR_LIST_STATES,
  QUICK_TASK_FILTER_DEFAULTS,
  QUICK_TASK_SORT_FIELDS,
  QUICK_TASK_TIME_RANGES,
  BOARD_COLUMNS,
  BOARD_SHOWS,
} from "@eva/shared";
import { SANDBOX_TABS, type SandboxTab } from "@eva/shared/appTabSlug";
import type { DocViewerTab } from "./docViewerTabs";
import {
  PROJECT_STAGES,
} from "@eva/shared/projectView";
import {
  parseAsBoolean,
  parseAsString,
  parseAsStringLiteral,
  parseAsArrayOf,
  parseAsInteger,
} from "nuqs";

const searchOptions = { history: "replace" as const };
const tabOptions = { history: "push" as const };

export const searchParser = parseAsString
  .withDefault("")
  .withOptions(searchOptions);

export const boardShowParser = parseAsStringLiteral(BOARD_SHOWS)
  .withDefault(QUICK_TASK_FILTER_DEFAULTS.show)
  .withOptions(searchOptions);

export const statusesParser = parseAsArrayOf(
  parseAsStringLiteral(BOARD_COLUMNS),
)
  .withDefault([...BOARD_COLUMNS])
  .withOptions(searchOptions);

const sortDirections = ["asc", "desc"] as const;
export const sortDirParser = parseAsStringLiteral(sortDirections)
  .withDefault("desc")
  .withOptions(searchOptions);

const timeRanges = ["24h", "7d", "30d", "90d", "all"] as const;
export const timeRangeParser = parseAsStringLiteral(timeRanges)
  .withDefault("30d")
  .withOptions(searchOptions);

export const appOverrideParser = parseAsString.withOptions(searchOptions);

export const quickTaskSortFieldParser = parseAsStringLiteral(
  QUICK_TASK_SORT_FIELDS,
).withOptions(searchOptions);

export const quickTaskSortDirParser =
  parseAsStringLiteral(sortDirections).withOptions(searchOptions);

export const quickTaskTimeRangeParser = parseAsStringLiteral(
  QUICK_TASK_TIME_RANGES,
)
  .withDefault(QUICK_TASK_FILTER_DEFAULTS.timeRange)
  .withOptions(searchOptions);

export const quickTaskUserParser = parseAsString
  .withDefault(QUICK_TASK_FILTER_DEFAULTS.user)
  .withOptions(searchOptions);

export const quickTaskTagsParser = parseAsArrayOf(parseAsString)
  .withDefault([])
  .withOptions(searchOptions);

export const hiddenProjectStagesParser = parseAsArrayOf(
  parseAsStringLiteral(PROJECT_STAGES),
)
  .withDefault([])
  .withOptions(searchOptions);

export const projectSortFieldParser = parseAsStringLiteral(PROJECT_SORT_FIELDS)
  .withDefault("created")
  .withOptions(searchOptions);

export type { SandboxTab };

export const fileViewerPathParser = parseAsString
  .withDefault("")
  .withOptions(searchOptions);

const markdownViews = ["rendered", "source"] as const;
export const markdownViewParser = parseAsStringLiteral(markdownViews)
  .withDefault("rendered")
  .withOptions(searchOptions);

export function isSessionSandboxTab(s: string): s is SandboxTab {
  return SANDBOX_TABS.some((tab) => tab === s);
}

const NON_VM_SANDBOX_TABS = new Set([
  "properties",
  "tasks",
  "review",
  "prd",
  "designs",
  "artifacts",
  "documents",
  "replies",
  "task-replies",
  "routines",
]);

export function isSandboxVmTab(tab: string): boolean {
  const id = sandboxTabIdFromParam(tab);
  return id.length > 0 && !NON_VM_SANDBOX_TABS.has(id);
}

export function isLegacyDesktopSandboxTab(s: string): boolean {
  return s === "desktop";
}

export function isLegacyTaskSandboxTab(s: string): boolean {
  return s === "task";
}

export function isLegacyDiffsSandboxTab(s: string): boolean {
  return s === "diffs";
}

export function isLegacyPrSandboxTab(s: string): boolean {
  return s === "pr";
}

const taskRouteSandboxTabs = [
  "preview",
  "browser",
  "editor",
  "computer",
  "review",
  "files",
  "artifacts",
  "documents",
  "replies",
] as const;
export type TaskRouteSandboxTab = (typeof taskRouteSandboxTabs)[number];

export function isTaskRouteSandboxTab(s: string): s is TaskRouteSandboxTab {
  return taskRouteSandboxTabs.some((tab) => tab === s);
}

const reviewTabs = ["summary", "timeline", "diffs", "prs"] as const;
export type ReviewTab = (typeof reviewTabs)[number];
export const REVIEW_DEFAULT_TAB: ReviewTab = "summary";

export function isReviewTab(s: string): s is ReviewTab {
  return reviewTabs.some((tab) => tab === s);
}

export function canonicalReviewTab(s: string): ReviewTab | undefined {
  if (s === "diff" || s === "changes" || s === "code") return "diffs";
  if (s === "overview" || s === "activity" || s === "checks" || s === "recap") {
    return "summary";
  }
  if (s === "commits") return "timeline";
  if (s === "pulls" || s === "pull-requests") return "prs";
  return isReviewTab(s) ? s : undefined;
}

const diffViews = ["unified", "split"] as const;
export type DiffView = (typeof diffViews)[number];
export function isDiffView(s: string): s is DiffView {
  return s === "unified" || s === "split";
}

export type ReviewPathTarget =
  | { kind: "summary" }
  | { kind: "timeline" }
  | { kind: "diffs"; diffView: DiffView };

export function reviewPathFromSearch(search: {
  prTab?: unknown;
  diffView?: unknown;
}): ReviewPathTarget {
  const tab =
    typeof search.prTab === "string"
      ? canonicalReviewTab(search.prTab)
      : undefined;
  if (tab === "summary") return { kind: "summary" };
  if (tab === "timeline") return { kind: "timeline" };
  const diffView =
    typeof search.diffView === "string" && isDiffView(search.diffView)
      ? search.diffView
      : "unified";
  return { kind: "diffs", diffView };
}
/**
 * Nuqs's TanStack adapter concatenates `pathname + '?file=…'`. TanStack
 * resolvePath keeps the `?…` inside `$sandboxTab`, so the tab id must be
 * peeled before comparing or falling back to Preview.
 */
export function sandboxTabIdFromParam(raw: string): string {
  const q = raw.indexOf("?");
  return q === -1 ? raw : raw.slice(0, q);
}

function decodeCorruptedSearchValue(raw: string | null): string | undefined {
  if (raw === null) return undefined;
  try {
    return raw.includes("%") ? decodeURIComponent(raw) : raw;
  } catch {
    return raw;
  }
}

export function splitCorruptedSandboxTabParam(raw: string): {
  tab: string;
  diffFile?: string;
  diffView?: DiffView;
  file?: string;
} | null {
  const q = raw.indexOf("?");
  if (q === -1) return null;
  const tab = raw.slice(0, q);
  const params = new URLSearchParams(raw.slice(q + 1));
  const diffFile = decodeCorruptedSearchValue(params.get("diffFile"));
  const file = decodeCorruptedSearchValue(params.get("file"));
  const diffViewRaw = params.get("diffView");
  const diffView: DiffView | undefined =
    diffViewRaw === "unified" || diffViewRaw === "split"
      ? diffViewRaw
      : undefined;
  return { tab, diffFile, diffView, file };
}

export function parseDiffSearchFields(search: {
  diffFile?: string;
  diffView?: string;
  prTab?: string;
}): {
  diffFile: string | undefined;
  diffView: DiffView | undefined;
  prTab: ReviewTab | undefined;
} {
  return {
    diffFile: typeof search.diffFile === "string" ? search.diffFile : undefined,
    diffView:
      search.diffView === "unified" || search.diffView === "split"
        ? search.diffView
        : undefined,
    prTab:
      typeof search.prTab === "string"
        ? canonicalReviewTab(search.prTab)
        : undefined,
  };
}

export const designVariationParser = parseAsString
  .withDefault("0")
  .withOptions(tabOptions);

const viewModes = ["desktop", "mobile"] as const;
export const viewModeParser = parseAsStringLiteral(viewModes)
  .withDefault("desktop")
  .withOptions(tabOptions);

export const snapshotSettingsTabs = ["configuration", "status", "builds"] as const;
export type SnapshotSettingsTab = (typeof snapshotSettingsTabs)[number];

export function isSnapshotSettingsTab(s: string): s is SnapshotSettingsTab {
  return snapshotSettingsTabs.some((tab) => tab === s);
}

export {
  DOC_VIEWER_DEFAULT_TAB,
  isDocViewerTab,
  type DocViewerTab,
} from "./docViewerTabs";

export type RecapDocTab = "recap" | "summary";

export function canonicalizeRecapDocTab(tab: DocViewerTab): RecapDocTab {
  if (tab === "summary" || tab === "content") return "summary";
  return "recap";
}

const docModes = ["editing", "suggesting", "viewing"] as const;
export type DocMode = (typeof docModes)[number];
export const docModeParser = parseAsStringLiteral(docModes)
  .withDefault("editing")
  .withOptions(searchOptions);

export const sourcePanelItemParser = parseAsString.withOptions(tabOptions);

export const CHAT_LOG_PANEL_ITEM = "log";

export const chatLogKindParser =
  parseAsStringLiteral(CHAT_LOG_ENTRY_KINDS).withOptions(searchOptions);

export const feedbackSentimentParser =
  parseAsStringLiteral(FEEDBACK_SENTIMENTS).withOptions(searchOptions);
export const feedbackAuthorParser =
  parseAsStringLiteral(FEEDBACK_AUTHORS).withOptions(searchOptions);
export const feedbackRepoParser = parseAsString.withOptions(searchOptions);

export const reviewPullRequestParser = parseAsString.withOptions(searchOptions);

const automationTabs = ["latest", "run-history", "settings"] as const;
export type AutomationTab = (typeof automationTabs)[number];

export function isAutomationTab(s: string): s is AutomationTab {
  return automationTabs.some((tab) => tab === s);
}

export const AUTOMATION_DEFAULT_TAB: AutomationTab = "latest";

export const inboxSelectedParser = parseAsString.withOptions(searchOptions);

export const inboxHistoryParser = parseAsBoolean
  .withDefault(false)
  .withOptions(searchOptions);

export const messageLinkParser = parseAsString.withOptions(searchOptions);
export const previewCommentLinkParser = parseAsString.withOptions(searchOptions);
export const threadReplyLinkParser = parseAsString.withOptions(searchOptions);

export type { PullRequestListState } from "@eva/shared";
export const pullRequestListStateParser = parseAsStringLiteral(PR_LIST_STATES)
  .withDefault("open")
  .withOptions(searchOptions);

export const previewPortParser = parseAsInteger.withOptions(searchOptions);

export const subagentParser = parseAsString.withOptions(tabOptions);

export const replyThreadParser = parseAsString.withOptions(tabOptions);

export const branchParser = parseAsString
  .withDefault("main")
  .withOptions(searchOptions);

export const envVarScopes = ["repo", "team"] as const;
export type EnvVarScope = (typeof envVarScopes)[number];

export function isEnvVarScope(s: string): s is EnvVarScope {
  return envVarScopes.some((scope) => scope === s);
}

export const teamDetailTabs = [
  "activity",
  "members",
  "codebases",
  "secrets",
  "connections",
  "artifacts",
] as const;
export type TeamDetailTab = (typeof teamDetailTabs)[number];

export function isTeamDetailTab(s: string): s is TeamDetailTab {
  return teamDetailTabs.some((tab) => tab === s);
}

export const runGroupParser = parseAsString.withOptions(searchOptions);

const statsViews = ["impact", "usage", "runs"] as const;
export type StatsView = (typeof statsViews)[number];
export const statsViewParser = parseAsStringLiteral(statsViews)
  .withDefault("impact")
  .withOptions(searchOptions);

export const linkedRepoIdsParser = parseAsArrayOf(parseAsString)
  .withDefault([])
  .withOptions(searchOptions);

export const repoGroupIdParser = parseAsString
  .withDefault("")
  .withOptions(searchOptions);

const installDependenciesValues = ["1", "0"] as const;
export const installDependenciesParser = parseAsStringLiteral(
  installDependenciesValues,
)
  .withDefault("1")
  .withOptions(searchOptions);

export const stackOnPrParser = parseAsInteger.withOptions(searchOptions);
export const stackBaseParser = parseAsString.withOptions(searchOptions);

export const filesRootParser = parseAsString
  .withDefault("")
  .withOptions(searchOptions);
