import { MultipleChoiceQuestion } from "@/lib/components/plan/MultipleChoiceQuestion";
import type { ParsedQuestion } from "@eva/shared/pendingQuestion";
import { cn } from "@vvedantb/ui";

interface ChatQuestionDockProps {
  questions: ParsedQuestion[];
  onAnswer: (answer: string) => Promise<void>;
  onAnswerStructured?: (answers: Record<string, string>) => Promise<void>;
  isLoading: boolean;
  pinned?: boolean;
}

/**
 * The pending-question card, docked in the composer's slot instead of rendered
 * inline under the assistant bubble. The composer is hidden while a question is
 * open, so the answer UI has to own that fixed spot — inline it scrolled away
 * with the conversation. Padding matches ChatComposer's outer wrapper so the
 * swap does not shift the pane; long option lists scroll inside the card rather
 * than pushing the conversation out of view.
 *
 * `pinned`: a coordinator's question (`pendingQuestions.getPinned`). Its turn
 * already ended, so the composer stays open below the card and work goes on.
 */
export function ChatQuestionDock({
  questions,
  onAnswer,
  onAnswerStructured,
  isLoading,
  pinned = false,
}: ChatQuestionDockProps) {
  return (
    <div
      className={cn(
        "p-3 md:p-4 max-w-3xl mx-auto w-full",
        pinned && "pb-0 md:pb-0",
      )}
      data-chat-question-dock
    >
      <div
        className={cn(
          "overflow-y-auto rounded-surface bg-card p-3",
          pinned ? "max-h-[min(40dvh,24rem)]" : "max-h-[min(60dvh,34rem)]",
        )}
      >
        <MultipleChoiceQuestion
          key={questions.map((question) => question.question).join("\u0000")}
          questions={questions}
          onAnswer={onAnswer}
          {...(onAnswerStructured ? { onAnswerStructured } : {})}
          isLoading={isLoading}
        />
      </div>
    </div>
  );
}
