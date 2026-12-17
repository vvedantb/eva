import { MENTION_TRIGGERS, type MentionItem, type MentionKind } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChecklist, IconFileText, IconLayoutKanban, IconTerminal2, type IconProps } from "@tabler/icons-react-native";
import { PromptInputMenu, PromptInputMenuItem } from "@vvedantb/native-ui/ai";
import { ProviderIcon } from "@vvedantb/native-ui/brand";
import type { ComponentType } from "react";
import type { MentionMenuState } from "@/chat/useMentionComposer";
import { InitialsAvatar } from "@/ui/InitialsAvatar";
import { useScheme } from "@/ui/theme";

const KIND_ICON: Record<MentionKind, ComponentType<IconProps>> = {
  document: IconFileText,
  session: IconTerminal2,
  project: IconLayoutKanban,
  quickTask: IconChecklist,
};

/**
 * The web chat composer's `@` / `#` / `/` picker (titled from the shared
 * trigger table: "Mentions", "Data", "Skills"), docked above the composer: a row per match, a tap picks it. A teammate leads
 * with their initials, a data entry ends with its kind icon (in a pill with
 * the repo name when it is from another repo), a skill with its source badge (a provider's with its mark). Android back closes it
 * (`onDismiss`), as Escape on the web. Give it to `PromptInput` as `menu`
 * while `useMentionComposer().menu` is set.
 */
export function MentionMenu({
  menu,
  onPick,
  onDismiss,
}: {
  menu: MentionMenuState;
  onPick: (item: MentionItem) => void;
  onDismiss: () => void;
}) {
  const scheme = useScheme();
  const trigger = MENTION_TRIGGERS[menu.trigger.kind];
  const slash = menu.trigger.kind === "slash";
  const muted = EVA_THEME[scheme].mutedForeground;
  const row = (item: MentionItem, index: number) => {
    const person = menu.peopleIds.has(item.id);
    const Kind = item.kind ? KIND_ICON[item.kind] : undefined;
    const otherRepo = Kind !== undefined && item.repoLabel !== undefined;
    return (
      <PromptInputMenuItem
        key={item.id}
        prefix={person ? undefined : trigger.char}
        label={item.label}
        description={item.description}
        leading={
          person ? (
            <InitialsAvatar user={{ fullName: item.label }} size={24} />
          ) : undefined
        }
        trailing={Kind && !otherRepo ? <Kind size={16} color={muted} /> : undefined}
        badge={otherRepo ? item.repoLabel : item.badge}
        badgeIcon={
          otherRepo ? (
            <Kind size={11} color={muted} />
          ) : item.provider ? (
            <ProviderIcon provider={item.provider} size={11} />
          ) : undefined
        }
        selected={index === 0}
        onPress={() => onPick(item)}
      />
    );
  };
  return (
    <PromptInputMenu
      title={trigger.title}
      empty={slash && !menu.hasAny ? "No available skills." : undefined}
      onDismiss={onDismiss}
    >
      {menu.rows.map(row)}
    </PromptInputMenu>
  );
}
