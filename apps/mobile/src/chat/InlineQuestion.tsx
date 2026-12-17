import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { formatQuestionAnswers, type ParsedQuestion } from "@eva/shared/pendingQuestion";
import { ChoiceQuestion } from "@vvedantb/native-ui/ai";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import { View } from "react-native";
import { useChatSend } from "@/chat/useChatSend";
import { useScheme } from "@/ui/theme";

/**
 * A coordinator's question (`pendingQuestions.getPinned`), in the transcript
 * under the Eva reply that asked it, as the web `ChatInlineQuestion`. Its turn
 * already ended, so the composer stays open; answering sends the picks as a
 * chat message, then unpins the question so the card leaves.
 */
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
  const theme = EVA_THEME[useScheme()];
  const send = useChatSend();
  const closePinned = useMutation(api.pendingQuestions.closePinned);
  return (
    <View className="rounded-xl p-3" style={{ backgroundColor: theme.card }}>
      <ChoiceQuestion
        questions={questions}
        buttonWeight="semibold"
        onSubmit={async (answers) => {
          try {
            await send({ target, message: formatQuestionAnswers(questions, answers), attachmentStorageIds: [] });
            await closePinned({ entityId: parentId, askedAt });
          } catch {
            toast.error("Couldn't send your answer");
          }
        }}
      />
    </View>
  );
}
