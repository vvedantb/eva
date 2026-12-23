import { useConvex } from "convex/react";
import { useNavigate } from "@tanstack/react-router";
import { api, type Id } from "@eva/backend";
import {
  ConfirmSkipHint,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  skipConfirmTitle,
} from "@vvedantb/ui";
import {
  IconClipboard,
  IconCopy,
  IconDownload,
  IconExternalLink,
  IconLink,
  IconMarkdown,
  IconMessage,
  IconPencil,
  IconTrash,
} from "@tabler/icons-react";
import {
  chatSourceKindLabel,
  chatSourceRoute,
  type ChatSource,
} from "@/lib/components/sandbox/chatSource";
import { downloadMarkdownFile } from "@/lib/utils/downloadMarkdownFile";
import { mutationError, withMutationToast } from "@/lib/utils/mutationToast";

interface DocMenuItemsProps {
  doc: {
    _id: Id<"docs">;
    title: string;
    hasContent: boolean;
    source: ChatSource | null;
  };
  href: string;
  onNavigate?: () => void;
  onRenameRequest: () => void;
  onDeleteRequest: () => void;
}

function markdownFileName(title: string): string {
  const name = title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  return `${name || "document"}.md`;
}

export function DocMenuItems({
  doc,
  href,
  onNavigate,
  onRenameRequest,
  onDeleteRequest,
}: DocMenuItemsProps) {
  const convex = useConvex();
  const navigate = useNavigate();
  const sourceRoute = doc.source
    ? chatSourceRoute(doc.source, "documents")
    : null;

  const loadMarkdown = async () => {
    const full = await convex.query(api.docs.get, { id: doc._id });
    if (!full) throw new Error("Document not found");
    return full.content;
  };

  const copyMarkdown = () => {
    const text = loadMarkdown().then(
      (content) => new Blob([content], { type: "text/plain" }),
    );
    void withMutationToast(
      navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]),
      "Markdown copied",
      "Couldn't copy the document",
      "doc-copy",
    ).catch(() => {});
  };

  const download = () => {
    loadMarkdown().then(
      (content) => downloadMarkdownFile(markdownFileName(doc.title), content),
      () => mutationError("Couldn't download the document", "doc-download"),
    );
  };

  return (
    <>
      <ContextMenuItem
        onSelect={() => {
          window.open(href, "_blank", "noopener,noreferrer");
        }}
      >
        <IconExternalLink size={16} />
        Open in new tab
      </ContextMenuItem>
      {doc.source && sourceRoute ? (
        <ContextMenuItem
          onSelect={() => {
            void navigate({ to: sourceRoute.to, params: sourceRoute.params });
            if (onNavigate) onNavigate();
          }}
        >
          <IconMessage size={16} />
          Open {chatSourceKindLabel(doc.source.kind).toLowerCase()}
        </ContextMenuItem>
      ) : null}
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={onRenameRequest}>
        <IconPencil size={16} />
        Rename
      </ContextMenuItem>
      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <IconCopy size={16} />
          Copy
        </ContextMenuSubTrigger>
        <ContextMenuSubContent>
          <ContextMenuItem
            onSelect={() => {
              void navigator.clipboard.writeText(doc.title);
            }}
          >
            <IconClipboard size={16} />
            Title
          </ContextMenuItem>
          <ContextMenuItem
            onSelect={() => {
              void navigator.clipboard.writeText(window.location.origin + href);
            }}
          >
            <IconLink size={16} />
            Link
          </ContextMenuItem>
          <ContextMenuItem disabled={!doc.hasContent} onSelect={copyMarkdown}>
            <IconMarkdown size={16} />
            Markdown
          </ContextMenuItem>
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuItem disabled={!doc.hasContent} onSelect={download}>
        <IconDownload size={16} />
        Download
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem
        className="text-destructive"
        title={skipConfirmTitle("Delete")}
        onSelect={onDeleteRequest}
      >
        <IconTrash size={16} />
        Delete
        <ConfirmSkipHint />
      </ContextMenuItem>
    </>
  );
}
