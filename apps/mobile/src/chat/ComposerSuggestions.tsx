import { DONE_LABELS, type MentionItem } from "@eva/shared";
import { BOARD_COPY } from "@eva/shared/boardAction";
import {
  IconCheck,
  IconGitMerge,
  IconHammer,
  IconLayoutKanban,
  IconPhoto,
  IconSparkles,
  IconWand,
} from "@tabler/icons-react-native";
import { Suggestions } from "@vvedantb/native-ui/ai";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { useClipboardHasImage } from "@/chat/clipboardImage";
import { type ChipBlurTarget, GlassChip } from "@/chat/GlassChip";

const CHIP_ENTER = FadeIn.duration(150).reduceMotion(ReduceMotion.System);

const CHIP_MAX_CHARS = 36;

function clipChip(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > CHIP_MAX_CHARS ? `${line.slice(0, CHIP_MAX_CHARS - 1).trimEnd()}…` : line;
}

const NO_SKILLS: readonly MentionItem[] = [];

export function ComposerSuggestions({
  blurTarget,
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
  /** The messages the chips float over. */
  blurTarget: ChipBlurTarget;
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
    <Animated.View entering={CHIP_ENTER} pointerEvents="box-none" style={{ alignItems: "flex-start" }}>
      <Suggestions className="w-auto max-w-full" contentContainerClassName="px-3 py-2">
        {onResolveConflicts ? (
          <GlassChip
            icon={IconHammer}
            label="Resolve conflicts"
            onPress={onResolveConflicts}
            blurTarget={blurTarget}
            testID="resolve-conflicts-chip"
          />
        ) : null}
        {merge ? (
          <GlassChip icon={IconGitMerge} label={merge.label} onPress={merge.onPress} blurTarget={blurTarget} testID="merge-pr-chip" />
        ) : null}
        {onRecap ? (
          <GlassChip icon={IconSparkles} label="Recap chat" onPress={onRecap} blurTarget={blurTarget} testID="recap-chip" />
        ) : null}
        {onAddToBoard ? (
          <GlassChip
            icon={IconLayoutKanban}
            label={BOARD_COPY.add.label}
            onPress={onAddToBoard}
            blurTarget={blurTarget}
            testID="add-to-board-chip"
          />
        ) : null}
        {onMarkDone ? (
          <GlassChip icon={IconCheck} label={DONE_LABELS.markDone} onPress={onMarkDone} blurTarget={blurTarget} testID="mark-done-chip" />
        ) : null}
        {prediction !== null ? (
          <GlassChip
            icon={IconWand}
            label={clipChip(prediction)}
            accessibilityLabel={prediction}
            onPress={() => onUsePrediction?.(prediction)}
            blurTarget={blurTarget}
            testID="prediction-chip"
          />
        ) : null}
        {completion !== undefined ? (
          <CompletionChip completion={completion} onUse={(rest) => onUseCompletion?.(rest)} blurTarget={blurTarget} />
        ) : null}
        {hasImage ? (
          <GlassChip icon={IconPhoto} label="Paste image" onPress={onPaste} blurTarget={blurTarget} testID="paste-image-chip" />
        ) : null}
        {skills.map((skill) => (
          <GlassChip
            key={skill.id}
            icon={IconSparkles}
            iconTone="primary"
            label={`/${skill.label}`}
            accessibilityLabel={`Add /${skill.label} to your message`}
            onPress={() => onPickSkill?.(skill)}
            blurTarget={blurTarget}
          />
        ))}
      </Suggestions>
    </Animated.View>
  );
}

function CompletionChip({
  completion,
  onUse,
  blurTarget,
}: {
  completion: string;
  onUse: (rest: string) => void;
  blurTarget?: ChipBlurTarget;
}) {
  return (
    <GlassChip
      icon={IconWand}
      label={`…${clipChip(completion)}`}
      accessibilityLabel={`Finish with "${completion.trim()}"`}
      onPress={() => onUse(completion)}
      blurTarget={blurTarget}
      testID="completion-chip"
    />
  );
}

export function FieldCompletion({ completion, onUse }: { completion: string | undefined; onUse: (rest: string) => void }) {
  if (completion === undefined) return null;
  return (
    <Animated.View entering={CHIP_ENTER}>
      <Suggestions contentContainerClassName="py-2">
        <CompletionChip completion={completion} onUse={onUse} />
      </Suggestions>
    </Animated.View>
  );
}
