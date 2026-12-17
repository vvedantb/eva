import { api, type AIProvider, type Id } from "@eva/backend";
import {
  EMPTY_MENTION_DRAFT,
  MENTION_TRIGGERS,
  chipKindOfToken,
  chipTokenPattern,
  dataMentionItems,
  dismissMentionDraft,
  editMentionDraft,
  harnessCatalogProvider,
  mentionDraftFromTokenized,
  mentionDraftMenu,
  mergeMentionItems,
  peopleMentionItems,
  pickMention,
  skillSlashItems,
  tokenizeMentionText,
  tokenizedToEditable,
  type MentionChipKind,
  type MentionDraft,
  type MentionItem,
  type MentionTrigger,
} from "@eva/shared";
import { useQuery } from "convex/react";
import { useMentionData, useOtherRepoMentionData } from "@eva/shared/pointInTimeQuery";
import { useState } from "react";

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
 * `mentions.searchOtherRepos` while a `#` query is typed,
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
  const [draft, setDraft] = useState<MentionDraft>(() => mentionDraftFromTokenized(initialTokenized));
  const edit = (next: MentionDraft) => {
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
  const extras = { hasEmptySkills: true, searchesOtherRepos: repoId !== undefined };
  const typing = mentionDraftMenu(draft, { mentions: items, skills }, extras);
  const otherRepoData = useOtherRepoMentionData(repoId, typing?.trigger.kind === "hash" ? typing.trigger.query : null);
  const pools = { mentions: otherRepoData ? [...items, ...dataMentionItems(otherRepoData)] : items, skills };

  const open = mentionDraftMenu(draft, pools, extras);
  const menu: MentionMenuState | null = open ? { ...open, peopleIds } : null;

  const pick = (item: MentionItem) => {
    if (!menu) return;
    edit(pickMention(draft, menu.trigger, item));
  };

  const setText = (text: string) => {
    const first = menu?.rows[0];
    if (first && text === `${draft.text}\n`) {
      pick(first);
      return;
    }
    edit(editMentionDraft(draft, text));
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

  const dismiss = () => setDraft(dismissMentionDraft(draft));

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
      edit(EMPTY_MENTION_DRAFT);
      return;
    }
    edit({
      text,
      inserted: null,
      dismissed: false,
      tokenMap: new Map([...draft.tokenMap].filter(([token]) => token !== pick.token)),
    });
  };

  const load = (tokenized: string) => setDraft(mentionDraftFromTokenized(tokenized));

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
