import type { AIProvider, Id } from "@eva/backend";
import { MENTION_CHIP_CHAR, harnessSkillTokenId, systemSkillTokenId, type MentionChipKind } from "./mentionText";

/**
 * What a `#` entry points at. Mirrors the backend `DataMentionKind` union — a
 * new kind there fails to assign here until it is added.
 */
export type MentionKind = "document" | "session" | "project" | "quickTask";

export interface MentionItem<TId extends string = string> {
  id: TId;
  label: string;
  description?: string;
  badge?: string;
  provider?: AIProvider;
  /** Set on `#` data rows only; people and Eva have none. */
  kind?: MentionKind;
  /** The doc, session, task or project number, for `#64`. */
  numId?: number;
  personUserId?: Id<"users">;
}

export type SlashItem<TId extends string = string> = MentionItem<TId>;

/**
 * The picker lists a composer holds: `mentions` (people, Eva and data rows
 * in one list, as `mergeMentionItems` builds it) and `skills`.
 */
export type MentionPools<TItem extends MentionItem = MentionItem> = {
  mentions: readonly TItem[];
  skills: readonly SlashItem[];
};

/**
 * The one trigger table, so the web and phone pickers cannot drift: each
 * chip kind's character, picker title and the rows it lists.
 */
export const MENTION_TRIGGERS = {
  at: { char: MENTION_CHIP_CHAR.at, title: "Mentions" },
  hash: { char: MENTION_CHIP_CHAR.hash, title: "Data" },
  slash: { char: MENTION_CHIP_CHAR.slash, title: "Skills" },
} as const satisfies Record<MentionChipKind, { char: string; title: string }>;

const TRIGGER_KINDS = ["at", "hash", "slash"] as const satisfies readonly MentionChipKind[];

/** The chip kind a picker row writes: `#` for data, `@` for people and Eva. */
export function mentionItemChipKind(item: Pick<MentionItem, "kind">): "at" | "hash" {
  return item.kind === undefined ? "at" : "hash";
}

/** The rows a trigger lists: people and Eva for `@`, data for `#`, skills for `/`. */
export function triggerPool<TItem extends MentionItem>(
  kind: MentionChipKind,
  pools: MentionPools<TItem>,
): readonly (TItem | SlashItem)[] {
  if (kind === "slash") return pools.skills;
  return pools.mentions.filter((item) => mentionItemChipKind(item) === kind);
}

/** The `@`, `#` or `/` the draft is typing, and the query after it. */
export interface MentionTrigger {
  kind: MentionChipKind;
  query: string;
  startIndex: number;
}

/** Where the last accepted picker item put its chip, and what it inserted. */
export interface InsertedToken {
  startIndex: number;
  token: string;
}

function isValidTrigger(value: string, triggerIndex: number): boolean {
  if (/\s/.test(value.slice(triggerIndex + 1))) return false;
  const charBefore = triggerIndex > 0 ? value[triggerIndex - 1] : "";
  return triggerIndex === 0 || (charBefore !== undefined && /\s/.test(charBefore));
}

/**
 * The last valid trigger in `value`, or null. A trigger opens only at the
 * start or after whitespace, so `abc#1`, a URL's `#` and `src/app` stay text.
 * `enabled` says which kinds have a picker on this surface.
 */
export function findMentionTrigger(
  value: string,
  enabled: Readonly<Record<MentionChipKind, boolean>>,
): MentionTrigger | null {
  let active: { kind: MentionChipKind; index: number } | null = null;
  for (const kind of TRIGGER_KINDS) {
    if (!enabled[kind]) continue;
    const index = value.lastIndexOf(MENTION_TRIGGERS[kind].char);
    if (index === -1 || !isValidTrigger(value, index)) continue;
    if (active === null || index >= active.index) active = { kind, index };
  }
  if (active === null) return null;
  return { kind: active.kind, query: value.slice(active.index + 1), startIndex: active.index };
}

/**
 * Which triggers open on a surface: a kind opens when it has rows, and `/`
 * also when the surface has an empty state for no skills. Gated on the
 * *unfiltered* lists, so a query that matches nothing shows "No matches"
 * instead of closing.
 */
export function enabledTriggers(
  pools: MentionPools,
  hasEmptySkills: boolean,
): Record<MentionChipKind, boolean> {
  return {
    at: triggerPool("at", pools).length > 0,
    hash: triggerPool("hash", pools).length > 0,
    slash: pools.skills.length > 0 || hasEmptySkills,
  };
}

/**
 * True when the trigger just found is nothing but the chip the last accept
 * inserted, still intact.
 *
 * A chip's own text is indistinguishable from an in-progress trigger — `/label`
 * with no whitespace after it — so whenever the trailing space that accepting
 * inserts goes missing, the picker reopens filtering by the chip's own label.
 * The space can go missing for reasons outside this module: a surface that
 * overrides `white-space` to a collapsing value lets the browser's editing
 * engine drop it on the next keystroke.
 *
 * Gated on the token still being present at that index, so backspacing into a
 * chip (a deliberate way to re-open the picker and pick something else) still
 * works — the value stops matching, and the trigger is honoured again.
 */
export function isInsertedTokenTrigger(
  value: string,
  triggerStartIndex: number,
  inserted: InsertedToken | null,
): boolean {
  if (inserted === null) return false;
  if (triggerStartIndex !== inserted.startIndex) return false;
  return value.startsWith(inserted.token, inserted.startIndex);
}

/**
 * Substring match against the label or description, or the row's exact
 * number (`#64`). A query can never contain whitespace — a space ends the
 * trigger — so one substring is enough.
 */
export function matchesMentionQuery(
  item: Pick<MentionItem, "label" | "description" | "numId">,
  query: string,
): boolean {
  const needle = query.toLowerCase();
  if (needle.length === 0) return true;
  if (item.numId !== undefined && String(item.numId) === needle) return true;
  return `${item.label} ${item.description ?? ""}`.toLowerCase().includes(needle);
}

/**
 * How well a row's number answers a digits-only query: a task or session
 * with that exact number first, then a doc or project with it, then the rest.
 */
function numberRank(item: Pick<MentionItem, "kind" | "numId">, query: string): number {
  if (!/^\d+$/.test(query) || item.numId === undefined || String(item.numId) !== query) return 2;
  return item.kind === "quickTask" || item.kind === "session" ? 0 : 1;
}

/**
 * The picker rows for a query: every match, an exact `#64` number match
 * first, then alphabetical. Not capped — callers need every doc/skill/person
 * available, not an alphabetical first-N subset.
 */
export function filterMentionItems<TItem extends MentionItem>(
  items: readonly TItem[],
  query: string,
  matches: (item: TItem, query: string) => boolean = matchesMentionQuery,
): TItem[] {
  return items
    .filter((item) => matches(item, query))
    .sort((a, b) => numberRank(a, query) - numberRank(b, query) || a.label.localeCompare(b.label));
}

/**
 * Accepting a picker row: the trigger and its query become the visible chip
 * (`@Label` / `#Label` / `/Label`) and a space. Returns the new draft and the
 * chip, for `isInsertedTokenTrigger`.
 */
export function acceptMentionTrigger(
  value: string,
  trigger: MentionTrigger,
  label: string,
): { value: string; inserted: InsertedToken } {
  const token = `${MENTION_TRIGGERS[trigger.kind].char}${label}`;
  const before = value.slice(0, trigger.startIndex);
  const after = value.slice(trigger.startIndex + trigger.query.length + 1);
  return { value: `${before}${token} ${after}`, inserted: { startIndex: trigger.startIndex, token } };
}

/**
 * Teammates who can be `@`-mentioned (`teamMembers.listForRepo`). Nameless,
 * email-less accounts have nothing to show in the picker.
 */
export function peopleMentionItems(
  members: ReadonlyArray<{ _id: Id<"users">; fullName?: string; email?: string }>,
): MentionItem<Id<"users">>[] {
  return members.flatMap((member) => {
    const label = member.fullName?.trim() || member.email?.trim();
    if (!label) return [];
    return [{ id: member._id, label, badge: "Person", personUserId: member._id }];
  });
}

/** `#` candidates (`mentions.listData`): docs, sessions, projects, quick tasks. */
export function dataMentionItems(
  data: ReadonlyArray<{ id: string; label: string; badge: string; kind: MentionKind; description?: string; numId?: number }>,
): MentionItem[] {
  return data.map((item) => ({
    id: item.id,
    label: item.label,
    badge: item.badge,
    kind: item.kind,
    ...(item.description !== undefined ? { description: item.description } : {}),
    ...(item.numId !== undefined ? { numId: item.numId } : {}),
  }));
}

/**
 * Merges teammate and data candidates into one alphabetical list (each
 * trigger takes its own rows with `triggerPool`), and returns the set of ids
 * that belong to people.
 *
 * Callers need that set because old messages hold data mentions as `@` tokens
 * byte-identical to a person's (`@[Label](convexId)`), so on the client the id
 * is the only way to tell them apart — a chip click should navigate for data
 * but do nothing for a person, and each kind gets a different hover card.
 */
export function mergeMentionItems(
  peopleItems: ReadonlyArray<MentionItem>,
  dataItems: MentionItem[],
): { items: MentionItem[]; peopleIds: ReadonlySet<string> } {
  const items: MentionItem[] = [...peopleItems, ...dataItems].sort((a, b) => a.label.localeCompare(b.label));
  return { items, peopleIds: new Set(peopleItems.map((person) => person.id)) };
}

/** One built-in skill a harness reports (`harnessSkills.getForProvider`). */
export interface HarnessSkill {
  name: string;
  description: string;
  argumentHint?: string;
}

const HARNESS_PROVIDER_METADATA: Partial<Record<AIProvider, { badge: string }>> = {
  claude: { badge: "Claude" },
};

function harnessProviderMetadata(provider: AIProvider | undefined): { badge: string } | undefined {
  return provider === undefined ? undefined : HARNESS_PROVIDER_METADATA[provider];
}

/** The provider whose harness catalog to load, if its catalog is known. */
export function harnessCatalogProvider(provider: AIProvider | undefined): AIProvider | undefined {
  return harnessProviderMetadata(provider) ? provider : undefined;
}

/**
 * Built-in skills each CLI harness ships with, surfaced in the `/` picker so
 * users can invoke them like repo skills. The harness executes them natively —
 * the backend strips the chip token down to the literal `/name` (see
 * `convex/_mentions/skillToken.ts`), so nothing is materialized in
 * the sandbox and no content sync is needed.
 *
 * This static list is the FALLBACK. The live catalog is reported by every
 * Claude sandbox at session start (`harnessSkills.upsertForProvider`, filtered
 * by `convex/_harnessSkills/filter.ts`) and read back by the skill pickers;
 * these entries only show until the first report lands, and while that query
 * is still loading, so the picker never renders empty.
 *
 * Curated from the Agent SDK init handshake (`initializationResult().commands`)
 * of the Claude Code build the sandboxes ran at the time (2.1.239):
 * agent-invocable prompt skills only. Local/terminal-UI commands (`/clear`,
 * `/config`, `/usage`, …) and ones that fight Eva's own orchestration
 * (`/batch`) are left out — the same exclusions the ingest filter applies.
 * Descriptions are the harness's own, trimmed for the picker row.
 */
export const CLAUDE_HARNESS_SKILLS: readonly HarnessSkill[] = [
  {
    name: "loop",
    description: "Run a prompt or slash command on a recurring interval (e.g. /loop 5m /foo, defaults to 10m)",
  },
  { name: "goal", description: "Set a goal Claude checks before stopping" },
  { name: "compact", description: "Free up context by summarizing the conversation so far" },
  {
    name: "deep-research",
    description:
      "Deep research harness — fan-out web searches, fetch sources, adversarially verify claims, synthesize a cited report",
  },
  {
    name: "verify",
    description:
      "Verify that a code change actually does what it's supposed to by exercising it end-to-end and observing behavior",
  },
  {
    name: "code-review",
    description: "Review the current diff for correctness bugs and reuse/simplification/efficiency cleanups",
  },
  { name: "review", description: "Review a GitHub pull request; for your working diff use /code-review" },
  {
    name: "simplify",
    description:
      "Review the changed code for reuse, simplification, efficiency, and altitude cleanups, then apply the fixes",
  },
  { name: "security-review", description: "Complete a security review of the pending changes on the current branch" },
  { name: "init", description: "Initialize a new CLAUDE.md file with codebase documentation" },
  {
    name: "run",
    description: "Launch and drive this project's app to see a change working in the real app, not just tests",
  },
  {
    name: "dataviz",
    description:
      "Create charts, graphs, plots, and dashboards that read as one system — elegant, accessible, consistent in light and dark",
  },
  {
    name: "claude-api",
    description:
      "Reference for the Claude API / Anthropic SDK — model ids, pricing, params, streaming, tool use, MCP, agents, caching",
  },
];

function harnessSkillsForProvider(
  provider: AIProvider | undefined,
  reported?: readonly HarnessSkill[] | null,
): readonly HarnessSkill[] {
  if (!harnessProviderMetadata(provider)) return [];
  return reported && reported.length > 0 ? reported : CLAUDE_HARNESS_SKILLS;
}

/**
 * The harness's own built-in skills, shown last. A repo or system skill of
 * the same name shadows the built-in — same precedence the harness applies
 * when a project skill collides with a bundled one.
 */
export function harnessSlashItems(
  provider: AIProvider | undefined,
  existingItems: ReadonlyArray<Pick<SlashItem, "label">>,
  reported?: readonly HarnessSkill[] | null,
): SlashItem[] {
  const takenLabels = new Set(existingItems.map((item) => item.label));
  const metadata = harnessProviderMetadata(provider);
  if (!metadata) return [];
  return harnessSkillsForProvider(provider, reported).flatMap((skill) =>
    takenLabels.has(skill.name)
      ? []
      : [
          {
            id: harnessSkillTokenId(skill.name),
            label: skill.name,
            description: skill.description,
            badge: metadata.badge,
            provider,
          },
        ],
  );
}

export function isClaudeSkillSourcePath(sourcePath: string | undefined): boolean {
  return sourcePath?.startsWith(".claude/skills/") === true;
}

interface RepoSkillCandidate {
  title: string;
  sourcePath?: string;
  available: boolean;
}

/** The repo skills a provider sees: Claude prefers its `.claude/skills` copy, others skip it. */
export function selectRepoSkillsForProvider<TSkill extends RepoSkillCandidate>(
  skills: ReadonlyArray<TSkill>,
  provider: AIProvider | undefined,
): TSkill[] {
  const available = skills.filter((skill) => skill.available);
  const genericTitles = new Set(
    available.filter((skill) => !isClaudeSkillSourcePath(skill.sourcePath)).map((skill) => skill.title),
  );
  const claudeTitles = new Set(
    available.filter((skill) => isClaudeSkillSourcePath(skill.sourcePath)).map((skill) => skill.title),
  );
  return available.filter((skill) => {
    const claudeOnly = isClaudeSkillSourcePath(skill.sourcePath);
    if (provider === "claude") return claudeOnly || !claudeTitles.has(skill.title);
    if (provider !== undefined) return !claudeOnly;
    return !claudeOnly || !genericTitles.has(skill.title);
  });
}

/**
 * The `/` skill list for a repo, from the three queries the pickers load:
 * skills synced from `.agents/skills` (`repoSkills.listByRepo`), the Eva system
 * skills installed on the repo (`repoSystemSkills.listForRepo`) and the
 * harness catalog (`harnessSkills.getForProvider`).
 *
 * The label is what the backend strips a chip down to, so a system skill must
 * be labelled with its raw registry name (`eva-capture`) — that is the name the
 * agent's skill directory carries in the sandbox.
 */
export function skillSlashItems(
  repoSkills: ReadonlyArray<RepoSkillCandidate & { _id: Id<"repoSkills">; description: string }>,
  systemSkills: ReadonlyArray<{ name: string; description: string; installed: boolean }>,
  provider: AIProvider | undefined,
  reported?: readonly HarnessSkill[] | null,
): SlashItem[] {
  const selectedRepoSkills = selectRepoSkillsForProvider(repoSkills, provider);
  const repoItems: SlashItem[] = selectedRepoSkills.map((skill) => ({
    id: skill._id,
    label: skill.title,
    description: skill.description,
    ...(isClaudeSkillSourcePath(skill.sourcePath) ? { badge: "Claude", provider: "claude" } : {}),
  }));
  const systemItems: SlashItem[] = systemSkills.flatMap((skill) =>
    skill.installed && !selectedRepoSkills.some((repo) => repo.title === skill.name)
      ? [{ id: systemSkillTokenId(skill.name), label: skill.name, description: skill.description, badge: "Eva" }]
      : [],
  );
  const harnessItems = harnessSlashItems(provider, [...systemItems, ...repoItems], reported);
  return [...systemItems, ...repoItems, ...harnessItems];
}
