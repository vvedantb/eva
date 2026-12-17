import { MultipleChoiceQuestion } from "@/lib/components/plan/MultipleChoiceQuestion";
import type { ParsedQuestion } from "@eva/shared/pendingQuestion";
import { cn } from "@vvedantb/ui";

interface ChatQuestionProps {
  questions: ParsedQuestion[];
  onAnswer: (answer: string) => Promise<void>;
  onAnswerStructured?: (answers: Record<string, string>) => Promise<void>;
  isLoading: boolean;
}

/**
 * `data-chat-question-dock` marks both variants: the Inbox's Q key focuses
 * whichever is on screen (`QUESTION_DOCK_SELECTOR`).
 */
function QuestionCard({
  questions,
  onAnswer,
  onAnswerStructured,
  isLoading,
  className,
}: ChatQuestionProps & { className?: string }) {
  return (
    <div
      className={cn("rounded-surface bg-card p-3", className)}
      data-chat-question-dock
    >
      <MultipleChoiceQuestion
        key={questions.map((question) => question.question).join("\u0000")}
        questions={questions}
        onAnswer={onAnswer}
        {...(onAnswerStructured ? { onAnswerStructured } : {})}
        isLoading={isLoading}
      />
    </div>
  );
}

/**
 * The pending-question card, docked in the composer's slot instead of rendered
 * inline under the assistant bubble. The composer is hidden while a question is
 * open, so the answer UI has to own that fixed spot — inline it scrolled away
 * with the conversation. Padding matches ChatComposer's outer wrapper so the
 * swap does not shift the pane; long option lists scroll inside the card rather
 * than pushing the conversation out of view.
 */
export function ChatQuestionDock(props: ChatQuestionProps) {
  return (
    <div className="p-3 md:p-4 max-w-3xl mx-auto w-full">
      <QuestionCard
        {...props}
        className="max-h-[min(60dvh,34rem)] overflow-y-auto"
      />
    </div>
  );
}

/**
 * A coordinator's question (`pendingQuestions.getPinned`), in the transcript
 * under the Eva reply that asked it, at the chat column's width. Its turn
 * already ended, so the composer stays open and work goes on; the card leaves
 * once the answer is sent.
 */
export function ChatInlineQuestion(props: ChatQuestionProps) {
  return <QuestionCard {...props} />;
}
