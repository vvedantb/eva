import { getAIModelProvider, normalizeAIModel, type AIModel, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { PromptInput } from "@vvedantb/native-ui/ai";
import { Button } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { useState } from "react";
import { Pressable, Text, TextInput, View, type TextStyle } from "react-native";
import { ComposerMentionChips, UserMessageText } from "@/chat/MentionChip";
import { MentionMenu } from "@/chat/MentionMenu";
import { PastedSecretsSheet } from "@/chat/PastedSecretsSheet";
import { useMentionComposer } from "@/chat/useMentionComposer";
import { displayTitle } from "@/ui/format";
import { useScheme } from "@/ui/theme";

export function TaskTitle({
  title,
  editable,
  lockReason,
  onSave,
}: {
  title: string;
  editable: boolean;
  lockReason: string | undefined;
  onSave: (title: string) => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const [editing, setEditing] = useState<{ from: string; text: string } | null>(null);
  const style: TextStyle = {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "500",
    color: theme.foreground,
  };
  if (editing !== null) {
    const save = () => {
      const trimmed = editing.text.trim();
      if (editing.text !== editing.from && trimmed && trimmed !== title) onSave(trimmed);
      setEditing(null);
    };
    return (
      <TextInput
        autoFocus
        accessibilityLabel="Task title"
        value={editing.text}
        onChangeText={(text) => setEditing({ ...editing, text })}
        onBlur={save}
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
        multiline
        className="font-instrument-sans-medium rounded-lg px-2 py-1"
        style={{
          ...style,
          marginHorizontal: -8,
          backgroundColor: theme.secondary,
        }}
      />
    );
  }
  return (
    <Pressable
      accessibilityRole={editable ? "button" : "header"}
      accessibilityLabel={displayTitle(title)}
      accessibilityHint={editable ? "Edits the title" : lockReason}
      disabled={!editable}
      onPress={() => setEditing({ from: title, text: title })}
      className="active:opacity-70"
    >
      <Text
        accessibilityRole="header"
        className="font-instrument-sans-medium"
        style={style}
      >
        {displayTitle(title)}
      </Text>
    </Pressable>
  );
}

export function TaskDescription({
  description,
  repoId,
  model,
  editable,
  onSave,
  onEditingChange,
}: {
  description: string | undefined;
  repoId: Id<"githubRepos">;
  model: AIModel | undefined;
  editable: boolean;
  onSave: (description: string) => void;
  onEditingChange?: (editing: boolean) => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const composer = useMentionComposer(
    repoId,
    getAIModelProvider(normalizeAIModel(model)),
  );
  const [editingFrom, setEditingFromState] = useState<string | null>(null);
  const setEditingFrom = (next: string | null) => {
    setEditingFromState(next);
    onEditingChange?.(next !== null);
  };
  const text = description?.trim() ?? "";
  if (editingFrom !== null) {
    return (
      <View className="gap-2">
        <PromptInput
          value={composer.text}
          onChangeText={composer.setText}
          menu={
            composer.menu ? (
              <MentionMenu
                menu={composer.menu}
                onPick={composer.pick}
                onDismiss={composer.dismiss}
              />
            ) : null
          }
          header={
            composer.picks.length > 0 ? (
              <ComposerMentionChips
                picks={composer.picks}
                onRemove={composer.removePick}
              />
            ) : undefined
          }
          onSubmit={(next) => {
            const tokenized = composer.tokenize(next).trim();
            if (tokenized !== editingFrom && tokenized !== text) onSave(tokenized);
            setEditingFrom(null);
          }}
          placeholder="Add description..."
          accessibilityLabel="Task description"
        />
        <PastedSecretsSheet held={composer.heldSecrets} />
        <View className="flex-row justify-end">
          <Button variant="ghost" size="sm" onPress={() => setEditingFrom(null)}>
            Cancel
          </Button>
        </View>
      </View>
    );
  }
  const body = text ? (
    <UserMessageText content={text} />
  ) : (
    <Text
      className="font-instrument-sans text-sm"
      style={{ color: withAlpha(theme.mutedForeground, 0.6) }}
    >
      {editable ? "Add description..." : "No description"}
    </Text>
  );
  const startEditing = () => {
    composer.load(text);
    setEditingFrom(text);
  };
  return (
    <Pressable
      accessibilityRole={editable ? "button" : undefined}
      accessibilityLabel={
        editable ? (text ? "Edit description" : "Add description") : undefined
      }
      onPress={editable ? startEditing : undefined}
      disabled={!editable}
      className="rounded-lg active:opacity-70"
    >
      {body}
    </Pressable>
  );
}
