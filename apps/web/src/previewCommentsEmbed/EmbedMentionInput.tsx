import { useConvex } from "convex/react";
import { api } from "@eva/backend";
import { DataMentionHoverCardBody } from "@/lib/components/mentions";
import {
  PeopleMentionInput,
  type MentionInputProps,
} from "@/lib/components/mentions/PeopleMentionInput";
import { usePreviewCommentLinks } from "@/lib/components/previewComments/PreviewCommentCard";
import { dataMentionPath } from "@/lib/dataMentionPath";
import { useDataMentionItems } from "@/lib/hooks/useDataMentionItems";
import { TOKEN_CHAT_ID } from "./tokenConvexClient";

/**
 * The Preview tab's thread reply input on a direct link: people, @Eva and the
 * token chat's repo `#` items. A chip opens its Eva page in a new tab, since
 * the previewed app has no Eva router.
 */
function EmbedMentionInput(props: MentionInputProps) {
  const dataItems = useDataMentionItems(props.repoId);
  const links = usePreviewCommentLinks(TOKEN_CHAT_ID);
  const convex = useConvex();
  const open = async (id: string) => {
    const entity = await convex.query(api.mentions.getEntity, { id });
    const path = entity ? dataMentionPath(entity) : null;
    if (path && links) window.open(new URL(path, links.chatUrl).href, "_blank", "noopener");
  };
  return (
    <PeopleMentionInput
      {...props}
      data={{
        items: dataItems,
        otherReposFrom: undefined,
        onChipClick: (id) => void open(id),
        renderHoverCard: (id) => <DataMentionHoverCardBody entityId={id} />,
      }}
    />
  );
}

export function renderEmbedMentionInput(props: MentionInputProps) {
  return <EmbedMentionInput {...props} />;
}
