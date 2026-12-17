import type { AIProvider, Id } from "@eva/backend";
import { harnessSkillTokenId, systemSkillTokenId } from "./mentionText";
import type { MentionKind, PickerItem } from "./mentionPicker";

export {
  MENTION_TRIGGERS,
  acceptMentionTrigger,
  enabledTriggers,
  filterMentionItems,
  findMentionTrigger,
  isInsertedTokenTrigger,
  matchesMentionQuery,
  mentionItemChipKind,
  triggerPool,
  type InsertedToken,
  type MentionKind,
  type MentionTrigger,
  type PickerItem,
  type PickerPools,
} from "./mentionPicker";

export interface MentionItem<TId extends string = string> extends PickerItem<TId> {
  provider?: AIProvider;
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
  data: ReadonlyArray<{
    id: string;
    label: string;
    badge: string;
    kind: MentionKind;
    description?: string;
    numId?: number;
    repoLabel?: string;
  }>,
): MentionItem[] {
  return data.map((item) => ({
    id: item.id,
    label: item.label,
    badge: item.badge,
    kind: item.kind,
    ...(item.description !== undefined ? { description: item.description } : {}),
    ...(item.numId !== undefined ? { numId: item.numId } : {}),
    ...(item.repoLabel !== undefined ? { repoLabel: item.repoLabel } : {}),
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
