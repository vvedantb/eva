import { DONE_LABELS, type MentionItem } from "@eva/shared";
import { BOARD_COPY } from "@eva/shared/boardAction";
import { Suggestion, Suggestions } from "@vvedantb/native-ui/ai";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { useClipboardHasImage } from "@/chat/clipboardImage";

const CHIP_ENTER = FadeIn.duration(150).reduceMotion(ReduceMotion.System);

const CHIP_MAX_CHARS = 36;

function clipChip(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > CHIP_MAX_CHARS ? `${line.slice(0, CHIP_MAX_CHARS - 1).trimEnd()}…` : line;
}

const NO_SKILLS: readonly MentionItem[] = [];

export function ComposerSuggestions({
  onPaste,
  skills = NO_SKILLS,
  onPickSkill,
  prediction = null,
  onUsePrediction,
  completion,
  onUseCompletion,
  onResolveConflicts,
  merge,
  onRecap,
  onAddToBoard,
  onMarkDone,
}: {
  onPaste: () => void;
  skills?: readonly MentionItem[];
  onPickSkill?: (item: MentionItem) => void;
  prediction?: string | null;
  onUsePrediction?: (text: string) => void;
  completion?: string;
  onUseCompletion?: (text: string) => void;
  onResolveConflicts?: () => void;
  merge?: { label: string; onPress: () => void };
  onRecap?: () => void;
  onAddToBoard?: () => void;
  onMarkDone?: () => void;
}) {
  const hasImage = useClipboardHasImage();
  const hasActions = [onResolveConflicts, merge, onRecap, onAddToBoard, onMarkDone].some((action) => action !== undefined);
  if (!hasActions && !hasImage && skills.length === 0 && prediction === null && completion === undefined) return null;
  return (
    <Animated.View entering={CHIP_ENTER} pointerEvents="box-none" style={{ alignItems: "flex-start", paddingBottom: 8 }}>
      <Suggestions className="w-auto max-w-full" contentContainerClassName="px-3">
        {onResolveConflicts ? (
          <Suggestion suggestion="Resolve conflicts" onPress={onResolveConflicts} testID="resolve-conflicts-chip">
            Resolve conflicts
          </Suggestion>
        ) : null}
        {merge ? (
          <Suggestion suggestion={merge.label} onPress={merge.onPress} testID="merge-pr-chip">
            {merge.label}
          </Suggestion>
        ) : null}
        {onRecap ? (
          <Suggestion suggestion="Recap chat" onPress={onRecap} testID="recap-chip">
            Recap chat
          </Suggestion>
        ) : null}
        {onAddToBoard ? <Suggestion suggestion={BOARD_COPY.add.label} onPress={onAddToBoard} testID="add-to-board-chip" /> : null}
        {onMarkDone ? <Suggestion suggestion={DONE_LABELS.markDone} onPress={onMarkDone} testID="mark-done-chip" /> : null}
        {prediction !== null ? (
          <Suggestion suggestion={prediction} onPress={() => onUsePrediction?.(prediction)} testID="prediction-chip">
            {clipChip(prediction)}
          </Suggestion>
        ) : null}
        {completion !== undefined ? <CompletionSuggestion completion={completion} onUse={(rest) => onUseCompletion?.(rest)} /> : null}
        {hasImage ? <Suggestion suggestion="Paste image" onPress={onPaste} testID="paste-image-chip" /> : null}
        {skills.map((skill) => (
          <Suggestion key={skill.id} suggestion={`Add /${skill.label} to your message`} onPress={() => onPickSkill?.(skill)}>
            {`/${skill.label}`}
          </Suggestion>
        ))}
      </Suggestions>
    </Animated.View>
  );
}

function CompletionSuggestion({ completion, onUse }: { completion: string; onUse: (rest: string) => void }) {
  return (
    <Suggestion suggestion={`Finish with "${completion.trim()}"`} onPress={() => onUse(completion)} testID="completion-chip">
      {`…${clipChip(completion)}`}
    </Suggestion>
  );
}

export function FieldCompletion({ completion, onUse }: { completion: string | undefined; onUse: (rest: string) => void }) {
  if (completion === undefined) return null;
  return (
    <Animated.View entering={CHIP_ENTER}>
      <Suggestions>
        <CompletionSuggestion completion={completion} onUse={onUse} />
      </Suggestions>
    </Animated.View>
  );
}
