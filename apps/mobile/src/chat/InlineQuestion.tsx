import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { formatQuestionAnswers, type ParsedQuestion } from "@eva/shared/questionAnswers";
import { ChoiceQuestion } from "@vvedantb/native-ui/ai";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import { View } from "react-native";
import { useChatSend } from "@/chat/useChatSend";
import { useScheme } from "@/ui/theme";

export function QuestionCard({
  questions,
  onAnswer,
}: {
  questions: ParsedQuestion[];
  onAnswer: (answer: string) => Promise<void>;
}) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="rounded-xl p-3" style={{ backgroundColor: theme.card }}>
      <ChoiceQuestion
        questions={questions}
        buttonWeight="semibold"
        onSubmit={async (answers) => {
          try {
            await onAnswer(formatQuestionAnswers(questions, answers));
          } catch {
            toast.error("Couldn't send your answer");
          }
        }}
      />
    </View>
  );
}

export function InlineQuestion({
  target,
  parentId,
  askedAt,
  questions,
}: {
  target: string;
  parentId: string;
  askedAt: number;
  questions: ParsedQuestion[];
}) {
  const send = useChatSend();
  const closePinned = useMutation(api.pendingQuestions.closePinned);
  return (
    <QuestionCard
      questions={questions}
      onAnswer={async (message) => {
        await send({ target, message, attachmentStorageIds: [] });
        await closePinned({ entityId: parentId, askedAt });
      }}
    />
  );
}
