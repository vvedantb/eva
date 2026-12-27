import { MENTION_TRIGGERS, type MentionItem, type MentionKind } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconChecklist,
  IconFileText,
  IconLayoutKanban,
  IconTerminal2,
  type IconProps,
} from "@vvedantb/native-ui/icons";
import { PromptInputMenu, PromptInputMenuItem } from "@vvedantb/native-ui/ai";
import { ProviderIcon } from "@vvedantb/native-ui/brand";
import { Spinner, UserAvatar } from "@vvedantb/native-ui/primitives";
import type { ComponentType } from "react";
import { View } from "react-native";
import type { MentionMenuState } from "@/chat/useMentionComposer";
import { useScheme } from "@/ui/theme";

const KIND_ICON: Record<MentionKind, ComponentType<IconProps>> = {
  document: IconFileText,
  session: IconTerminal2,
  project: IconLayoutKanban,
  quickTask: IconChecklist,
};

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
            <UserAvatar user={{ fullName: item.label, accentColor: item.accentColor }} size={24} />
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
      {menu.loading && menu.rows.length === 0 ? (
        <View className="px-3 py-2.5">
          <Spinner size="sm" />
        </View>
      ) : (
        menu.rows.map(row)
      )}
    </PromptInputMenu>
  );
}
