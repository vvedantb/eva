import type { Doc } from "@eva/backend";
import { effectiveSeverity, sortFindings, type FindingSeverity } from "./automationFindings";
import { repoBasePath, type RepoPathFields } from "./repoPath";
import { formatDuration } from "./utils/duration";

export const RUN_LINK_PARAM = "run";

export const RUN_VIDEO_FPS = 30;
export const RUN_VIDEO_BEAT_FRAMES = 20;
const BAR_FRAMES = RUN_VIDEO_BEAT_FRAMES * 4;

const ITEMS_PER_SCENE = 3;
const MAX_BODY_SCENES = 3;
const MAX_TEXT_LENGTH = 130;

type RunVideoContent =
  | { kind: "title"; title: string; startedAt: number; lead: string | null }
  | { kind: "highlights"; heading: string | null; items: string[] }
  | { kind: "findings"; items: Array<{ title: string; severity: FindingSeverity }> }
  | { kind: "outro"; headline: string; duration: string | null };

export type RunVideoScene = RunVideoContent & { durationInFrames: number };

type VideoRun = Pick<
  Doc<"automationRuns">,
  "status" | "startedAt" | "finishedAt" | "resultSummary" | "prUrl" | "findings"
>;

type Report = {
  lead: string | null;
  groups: Array<{ heading: string | null; items: string[] }>;
};

export function runVideoScenes(title: string, run: VideoRun): RunVideoScene[] | null {
  if (run.status !== "success") return null;
  const report = parseReport(run.resultSummary ?? "");
  const findings = sortFindings(run.findings ?? []);
  const body: RunVideoContent[] =
    findings.length > 0
      ? chunk(findings).map((items) => ({
          kind: "findings",
          items: items.map((finding) => ({
            title: shorten(plainText(finding.title)),
            severity: effectiveSeverity(finding),
          })),
        }))
      : report.groups.flatMap(({ heading, items }) =>
          chunk(items).map((page): RunVideoContent => ({ kind: "highlights", heading, items: page })),
        );
  if (body.length === 0 && report.lead === null) return null;

  const contents: RunVideoContent[] = [
    { kind: "title", title, startedAt: run.startedAt, lead: report.lead },
    ...body.slice(0, MAX_BODY_SCENES),
    {
      kind: "outro",
      headline: outroHeadline(run.prUrl, findings.length),
      duration: run.finishedAt === undefined ? null : formatDuration(run.startedAt, run.finishedAt),
    },
  ];
  return contents.map((content) => ({ ...content, durationInFrames: sceneBars(content) * BAR_FRAMES }));
}

export function runVideoLength(scenes: readonly RunVideoScene[]): number {
  return scenes.reduce((total, scene) => total + scene.durationInFrames, 0);
}

export function automationRunHref(
  repo: RepoPathFields,
  automationNumId: number,
  runId: string,
  isLatest: boolean,
): string {
  const tab = isLatest ? "latest" : "run-history";
  return `${repoBasePath(repo)}/automations/${automationNumId}/${tab}?${RUN_LINK_PARAM}=${runId}`;
}

function sceneBars(content: RunVideoContent): number {
  switch (content.kind) {
    case "title":
      return content.lead === null ? 1 : 2;
    case "highlights":
    case "findings":
      return 2;
    case "outro":
      return 1;
  }
}

function outroHeadline(prUrl: string | undefined, findingCount: number): string {
  if (prUrl !== undefined) return "Pull request opened";
  if (findingCount > 0) return `${findingCount} finding${findingCount === 1 ? "" : "s"} to review`;
  return "Run complete";
}

function parseReport(markdown: string): Report {
  const text = markdown.replace(/```[\s\S]*?(```|$)/g, "").replace(/<!--[\s\S]*?-->/g, "").trim();
  if (text.startsWith("{")) return { lead: null, groups: [] };

  const groups: Report["groups"] = [];
  const paragraphs: string[] = [];
  let heading: string | null = null;
  for (const line of text.split("\n")) {
    const headingText = /^#{1,6}\s+(.+)$/.exec(line)?.[1];
    const bullet = /^ ?(?:[-*+]|\d+[.)])\s+(.+)$/.exec(line)?.[1];
    if (headingText !== undefined) {
      heading = plainText(headingText);
    } else if (bullet !== undefined) {
      const item = shorten(plainText(bullet));
      const group = groups.at(-1);
      if (group && group.heading === heading) group.items.push(item);
      else groups.push({ heading, items: [item] });
    } else if (/^[^\s|>]/.test(line) && !/^[-*_]{3,}\s*$/.test(line)) {
      paragraphs.push(plainText(line));
    }
  }

  const [first, ...rest] = paragraphs;
  if (groups.length === 0 && rest.length > 0) groups.push({ heading: null, items: rest.map(shorten) });
  return { lead: first === undefined ? null : shorten(first), groups };
}

function plainText(markdown: string): string {
  return markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/\*(\S[^*]*)\*/g, "$1")
    .trim();
}

function shorten(text: string): string {
  if (text.length <= MAX_TEXT_LENGTH) return text;
  const cut = text.slice(0, MAX_TEXT_LENGTH);
  const sentence = cut.lastIndexOf(". ");
  if (sentence > MAX_TEXT_LENGTH / 3) return cut.slice(0, sentence + 1);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space === -1 ? MAX_TEXT_LENGTH : space).replace(/[,;:]$/, "")}…`;
}

function chunk<T>(items: readonly T[]): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += ITEMS_PER_SCENE) pages.push(items.slice(i, i + ITEMS_PER_SCENE));
  return pages;
}
