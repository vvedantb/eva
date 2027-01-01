import { api, type AIProvider, type Id } from "@eva/backend";
import {
  EMPTY_MENTION_DRAFT,
  MENTION_TRIGGERS,
  chipKindOfToken,
  chipTokenPattern,
  dismissMentionDraft,
  editMentionDraft,
  harnessCatalogProvider,
  mentionDraftFromTokenized,
  mentionDraftMenu,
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
import { useHashMentionItems } from "@eva/shared/hashMentionItems";
import { secretsPastedBetween, type SecretTarget } from "@eva/shared/pastedSecrets";
import type { HeldPaste } from "@eva/shared/pastedSecretsForm";
import { useRepoSkillPicker } from "@eva/shared/repoSkillPicker";
import { useState } from "react";

export type ComposerPick = { kind: MentionChipKind; label: string; token: string };

export type HeldSecrets = {
  paste: HeldPaste;
  target: SecretTarget;
  onDone: (text: string) => void;
  onCancel: () => void;
};

export type MentionMenuState = {
  trigger: MentionTrigger;
  rows: MentionItem[];
  peopleIds: ReadonlySet<string>;
  hasAny: boolean;
  loading: boolean;
};

/** Render `PastedSecretsSheet` with `heldSecrets` beside the field: a paste with keys waits there for the user's choice. */
export function useMentionComposer(
  repoId: Id<"githubRepos"> | undefined,
  provider: AIProvider | undefined,
  onChange?: (tokenized: string) => void,
  extraPeople: readonly MentionItem[] = [],
  initialTokenized = "",
  inChat?: string,
) {
  const [draft, setDraft] = useState<MentionDraft>(() => mentionDraftFromTokenized(initialTokenized));
  const [heldPaste, setHeldPaste] = useState<HeldPaste | null>(null);
  const edit = (next: MentionDraft) => {
    setDraft(next);
    if (next.text !== draft.text) onChange?.(tokenizeMentionText(next.text, next.tokenMap));
  };
  const args = repoId ? { repoId } : "skip";
  const members = useQuery(api.teamMembers.listForRepo, args);
  const repoSkills = useRepoSkillPicker(repoId);
  const systemSkills = useQuery(api.repoSystemSkills.listForRepo, args);
  const catalogProvider = harnessCatalogProvider(provider);
  const harnessCatalog = useQuery(
    api.harnessSkills.getForProvider,
    catalogProvider && repoId ? { provider: catalogProvider } : "skip",
  );

  const people = [...extraPeople, ...peopleMentionItems(members ?? [])];
  const peopleIds = new Set(people.map((item) => item.id));
  const skills = repoId ? skillSlashItems(repoSkills ?? [], systemSkills ?? [], provider, harnessCatalog?.skills) : [];
  const extras = { hasEmptySkills: true, loadsData: repoId !== undefined };
  const typing = mentionDraftMenu(draft, { mentions: people, skills }, extras);
  const hashData = useHashMentionItems(repoId, typing?.trigger);
  const pools = { mentions: [...people, ...hashData.items], skills };

  const open = mentionDraftMenu(draft, pools, extras);
  const menu: MentionMenuState | null = open ? { ...open, peopleIds, loading: hashData.loading } : null;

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
    const secrets = repoId ? secretsPastedBetween(draft.text, text) : [];
    if (secrets.length > 0) {
      setHeldPaste({ text, secrets });
      return;
    }
    edit(editMentionDraft(draft, text));
  };

  const insert = (kind: "at" | "slash", item: MentionItem) => {
    const token = `${MENTION_TRIGGERS[kind].char}${item.label}`;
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

  const heldSecrets: HeldSecrets | null =
    heldPaste && repoId
      ? {
          paste: heldPaste,
          target: { repoId, inChat },
          onDone: (text) => {
            setHeldPaste(null);
            edit(editMentionDraft(draft, text));
          },
          onCancel: () => setHeldPaste(null),
        }
      : null;

  return {
    text: draft.text,
    heldSecrets,
    picks,
    removePick,
    setText,
    menu,
    pick,
    dismiss,
    restore,
    skills,
    insertSkill: (item: MentionItem) => insert("slash", item),
    insertPerson: (item: MentionItem) => {
      if (!draft.text.includes(`${MENTION_TRIGGERS.at.char}${item.label}`)) insert("at", item);
    },
    load,
    tokenize: (text: string) => tokenizeMentionText(text, draft.tokenMap),
  };
}
