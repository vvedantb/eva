import { MultipleChoiceQuestion } from "@/lib/components/plan/MultipleChoiceQuestion";
import type { ParsedQuestion } from "@eva/shared/questionAnswers";
import { cn } from "@vvedantb/ui";

interface ChatQuestionProps {
  questions: ParsedQuestion[];
  onAnswer: (answer: string) => Promise<void>;
  onAnswerStructured?: (answers: Record<string, string>) => Promise<void>;
  isLoading: boolean;
}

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

export function ChatInlineQuestion(props: ChatQuestionProps) {
  return <QuestionCard {...props} />;
}
