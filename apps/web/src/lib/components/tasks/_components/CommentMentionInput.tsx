import { DataMentionHoverCardBody } from "@/lib/components/mentions";
import {
  PeopleMentionInput,
  type MentionInputProps,
} from "@/lib/components/mentions/PeopleMentionInput";
import { useDataMentionItems } from "@/lib/hooks/useDataMentionItems";
import { useDataMentionNavigate } from "@/lib/useDataMentionNavigate";

/** A comment field with `@` people and `#` data mentions for the repo. */
export function CommentMentionInput(props: MentionInputProps) {
  const dataItems = useDataMentionItems(props.repoId);
  const navigateToData = useDataMentionNavigate();
  return (
    <PeopleMentionInput
      {...props}
      data={{
        items: dataItems,
        otherReposFrom: props.repoId,
        onChipClick: (id) => void navigateToData(id),
        renderHoverCard: (id) => <DataMentionHoverCardBody entityId={id} />,
      }}
    />
  );
}

/** `ReplyComposer`'s field in the Eva app (`ReplyMentionInputProvider`). */
export function renderCommentMentionInput(props: MentionInputProps) {
  return <CommentMentionInput {...props} />;
}
