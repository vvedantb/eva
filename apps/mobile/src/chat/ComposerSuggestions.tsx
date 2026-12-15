import type { MentionItem } from "@eva/shared";
import { Suggestion, Suggestions } from "@vvedantb/native-ui/ai";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { useClipboardHasImage } from "@/chat/clipboardImage";

const CHIP_ENTER = FadeIn.duration(150).reduceMotion(ReduceMotion.System);

const CHIP_MAX_CHARS = 36;

/** A chip shows one line in a scrolling row, so a long text is cut to fit the screen; the full text stays the chip's accessibility label and the value it hands back. */
function clipChip(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > CHIP_MAX_CHARS ? `${line.slice(0, CHIP_MAX_CHARS - 1).trimEnd()}…` : line;
}

const NO_SKILLS: readonly MentionItem[] = [];

/**
 * The kit suggestion chips over the composer, in one row:
 *
 * - "Paste image" while the clipboard holds an image (user choice): one tap
 *   attaches it, as the web's paste. The text box takes a pasted image too
 *   (`PromptInput` `onPasteImages`); the chip saves the long press.
 * - The web `SkillSuggestionChips` (`useSkillSuggestions`): one chip per
 *   skill Eva suggests for the draft, `/label` (the kit chip has no icon for
 *   the web sparkles). A tap adds the same `/skill` pick the `/` picker would.
 * - The web composer prediction (`useComposerPrediction`): the likely next
 *   message, where the web shows ghost text; a tap puts it in the composer.
 * - The web inline completion (`useInlineSuggestion`): the rest of the
 *   sentence being typed, where the web shows ghost text, as "…" and the
 *   words; a tap appends it to the draft.
 */
export function ComposerSuggestions({
  onPaste,
  skills = NO_SKILLS,
  onPickSkill,
  prediction = null,
  onUsePrediction,
  completion,
  onUseCompletion,
}: {
  onPaste: () => void;
  skills?: readonly MentionItem[];
  onPickSkill?: (item: MentionItem) => void;
  prediction?: string | null;
  onUsePrediction?: (text: string) => void;
  completion?: string;
  onUseCompletion?: (text: string) => void;
}) {
  const hasImage = useClipboardHasImage();
  if (!hasImage && skills.length === 0 && prediction === null && completion === undefined) return null;
  return (
    <Animated.View entering={CHIP_ENTER}>
      <Suggestions className="pb-2" contentContainerClassName="px-3">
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

/**
 * The web inline completion's ghost text as a kit suggestion chip: "…" and
 * the rest of the sentence; a tap hands it to `onUse` to append.
 */
export function CompletionSuggestion({ completion, onUse }: { completion: string; onUse: (rest: string) => void }) {
  return (
    <Suggestion suggestion={`Finish with "${completion.trim()}"`} onPress={() => onUse(completion)} testID="completion-chip">
      {`…${clipChip(completion)}`}
    </Suggestion>
  );
}

/** A prose field's completion under it: the chip in a one-chip row, or nothing while there is no completion. */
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
