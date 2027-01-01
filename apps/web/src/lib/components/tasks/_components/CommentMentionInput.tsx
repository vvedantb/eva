import { DataMentionHoverCardBody } from "@/lib/components/mentions";
import {
  PeopleMentionInput,
  type MentionInputProps,
} from "@/lib/components/mentions/PeopleMentionInput";
import { pastedSecretsGuard } from "@/lib/components/mentions/PastedSecretsDialog";
import { useDataMentionNavigate } from "@/lib/useDataMentionNavigate";

function CommentMentionInput({ secretTarget, ...props }: MentionInputProps) {
  const navigateToData = useDataMentionNavigate();
  return (
    <PeopleMentionInput
      {...props}
      pasteGuard={secretTarget && pastedSecretsGuard(secretTarget)}
      data={{
        onChipClick: (id) => void navigateToData(id),
        renderHoverCard: (id) => <DataMentionHoverCardBody entityId={id} />,
      }}
    />
  );
}

export function renderCommentMentionInput(props: MentionInputProps) {
  return <CommentMentionInput {...props} />;
}
