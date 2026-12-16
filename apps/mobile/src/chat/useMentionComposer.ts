import { api, type AIProvider, type Id } from "@eva/backend";
import {
  MENTION_TRIGGERS,
  acceptMentionTrigger,
  chipKindOfToken,
  chipTokenPattern,
  dataMentionItems,
  enabledTriggers,
  filterMentionItems,
  findMentionTrigger,
  harnessCatalogProvider,
  isInsertedTokenTrigger,
  mergeMentionItems,
  peopleMentionItems,
  skillSlashItems,
  tokenizeMentionText,
  tokenizedToEditable,
  triggerPool,
  type ChipTokenMap,
  type InsertedToken,
  type MentionChipKind,
  type MentionItem,
  type MentionTrigger,
} from "@eva/shared";
import { useQuery } from "convex/react";
import { useMentionData } from "@eva/shared/pointInTimeQuery";
import { useState } from "react";

type Draft = {
  text: string;
  tokenMap: ChipTokenMap;
  inserted: InsertedToken | null;
  dismissed: boolean;
};

const EMPTY_DRAFT: Draft = { text: "", tokenMap: new Map(), inserted: null, dismissed: false };

/** A pick still in the draft text: an `@` mention, a `#` data item or a `/` skill, by its label. */
export type ComposerPick = { kind: MentionChipKind; label: string; token: string };

/** The open picker: what it lists for the trigger the draft is typing. */
export type MentionMenuState = {
  trigger: MentionTrigger;
  rows: MentionItem[];
  peopleIds: ReadonlySet<string>;
  hasAny: boolean;
};

/**
 * The web chat composer's `@` people, `#` data and `/` skills for the phone:
 * the same candidate queries (`teamMembers.listForRepo`, `mentions.listData`,
 * `repoSkills.listByRepo`, `repoSystemSkills.listForRepo`,
 * `harnessSkills.getForProvider`), the same trigger table, filter and pick
 * (from `@eva/shared`), and `tokenize` builds the web's wire text on send.
 *
 * As the web on a touch screen, Return while the picker lists something picks
 * the first row instead of adding a line. `initialTokenized` (a saved draft's
 * text) seeds the first draft, its tokens as picks.
 */
export function useMentionComposer(
  repoId: Id<"githubRepos"> | undefined,
  provider: AIProvider | undefined,
  onChange?: (tokenized: string) => void,
  extraPeople: readonly MentionItem[] = [],
  initialTokenized = "",
) {
  const [draft, setDraft] = useState<Draft>(() => {
    if (initialTokenized === "") return EMPTY_DRAFT;
    const loaded = tokenizedToEditable(initialTokenized);
    return { text: loaded.displayText, tokenMap: loaded.tokenMap, inserted: null, dismissed: false };
  });
  const edit = (next: Draft) => {
    setDraft(next);
    if (next.text !== draft.text) onChange?.(tokenizeMentionText(next.text, next.tokenMap));
  };
  const args = repoId ? { repoId } : "skip";
  const members = useQuery(api.teamMembers.listForRepo, args);
  const data = useMentionData(args);
  const repoSkills = useQuery(api.repoSkills.listByRepo, args);
  const systemSkills = useQuery(api.repoSystemSkills.listForRepo, args);
  const catalogProvider = harnessCatalogProvider(provider);
  const harnessCatalog = useQuery(
    api.harnessSkills.getForProvider,
    catalogProvider && repoId ? { provider: catalogProvider } : "skip",
  );

  const merged = mergeMentionItems(peopleMentionItems(members ?? []), dataMentionItems(data ?? []));
  const items = [...extraPeople, ...merged.items];
  const peopleIds = new Set([...merged.peopleIds, ...extraPeople.map((item) => item.id)]);
  const skills = repoId ? skillSlashItems(repoSkills ?? [], systemSkills ?? [], provider, harnessCatalog?.skills) : [];
  const pools = { mentions: items, skills };

  const found = findMentionTrigger(draft.text, enabledTriggers(pools, true));
  const trigger = found && !isInsertedTokenTrigger(draft.text, found.startIndex, draft.inserted) ? found : null;
  const pool = trigger ? triggerPool(trigger.kind, pools) : [];
  const menu: MentionMenuState | null =
    trigger && !draft.dismissed
      ? { trigger, rows: filterMentionItems(pool, trigger.query), peopleIds, hasAny: pool.length > 0 }
      : null;

  const pick = (item: MentionItem) => {
    if (!trigger) return;
    const accepted = acceptMentionTrigger(draft.text, trigger, item.label);
    edit({
      text: accepted.value,
      inserted: accepted.inserted,
      dismissed: false,
      tokenMap: new Map(draft.tokenMap).set(accepted.inserted.token, item.id),
    });
  };

  const setText = (text: string) => {
    const first = menu?.rows[0];
    if (first && text === `${draft.text}\n`) {
      pick(first);
      return;
    }
    if (text === "") {
      edit(EMPTY_DRAFT);
      return;
    }
    const inserted = draft.inserted && text.startsWith(draft.inserted.token, draft.inserted.startIndex) ? draft.inserted : null;
    edit({ ...draft, text, inserted, dismissed: false });
  };

  const insertSkill = (item: MentionItem) => {
    const token = `${MENTION_TRIGGERS.slash.char}${item.label}`;
    const needsSpace = draft.text.length > 0 && !/\s$/.test(draft.text);
    edit({
      ...draft,
      text: `${draft.text}${needsSpace ? " " : ""}${token} `,
      inserted: { startIndex: draft.text.length + (needsSpace ? 1 : 0), token },
      dismissed: false,
      tokenMap: new Map(draft.tokenMap).set(token, item.id),
    });
  };

  const dismiss = () => setDraft({ ...draft, dismissed: true });

  const restore = (tokenized: string) => {
    const restored = tokenizedToEditable(tokenized);
    edit({
      text: draft.text.trim() === "" ? restored.displayText : `${draft.text}\n\n${restored.displayText}`,
      tokenMap: new Map([...draft.tokenMap, ...restored.tokenMap]),
      inserted: null,
      dismissed: false,
    });
  };

  const removePick = (pick: ComposerPick) => {
    const text = draft.text.replace(new RegExp(`${chipTokenPattern([pick.token]).source} ?`, "g"), "");
    if (text.trim() === "") {
      edit(EMPTY_DRAFT);
      return;
    }
    edit({
      text,
      inserted: null,
      dismissed: false,
      tokenMap: new Map([...draft.tokenMap].filter(([token]) => token !== pick.token)),
    });
  };

  const load = (tokenized: string) => {
    const loaded = tokenizedToEditable(tokenized);
    setDraft({ text: loaded.displayText, tokenMap: loaded.tokenMap, inserted: null, dismissed: false });
  };

  const picks: ComposerPick[] = [...draft.tokenMap.keys()].flatMap((token) => {
    const kind = chipKindOfToken(token);
    return kind && draft.text.includes(token) ? [{ kind, label: token.slice(1), token }] : [];
  });

  return {
    text: draft.text,
    picks,
    removePick,
    setText,
    menu,
    pick,
    dismiss,
    restore,
    skills,
    insertSkill,
    load,
    tokenize: (text: string) => tokenizeMentionText(text, draft.tokenMap),
  };
}
