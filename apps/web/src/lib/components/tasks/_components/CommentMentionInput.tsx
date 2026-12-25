import { DataMentionHoverCardBody } from "@/lib/components/mentions";
import {
  PeopleMentionInput,
  type MentionInputProps,
} from "@/lib/components/mentions/PeopleMentionInput";
import { useDataMentionNavigate } from "@/lib/useDataMentionNavigate";

function CommentMentionInput(props: MentionInputProps) {
  const navigateToData = useDataMentionNavigate();
  return (
    <PeopleMentionInput
      {...props}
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
