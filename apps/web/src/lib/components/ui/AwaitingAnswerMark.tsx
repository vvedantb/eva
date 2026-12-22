import { cn } from "@vvedantb/ui";
import { IconHelpCircle } from "@tabler/icons-react";

export function AwaitingAnswerMark({ className }: { className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center text-warning", className)}>
      <IconHelpCircle size={14} stroke={2} className="question-nudge" />
      <span className="sr-only">Waiting for your answer</span>
    </span>
  );
}
