import type { PreviewCommentDisplay } from "@eva/shared/previewAnnotationDisplay";
import { previewCommentAttachments } from "@eva/shared/attachmentLabels";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconWorld } from "@tabler/icons-react-native";
import { Pressable, Text, View } from "react-native";
import { UserAttachments } from "@/chat/media/UserAttachments";
import { useScheme } from "@/ui/theme";

export function PreviewCommentPage({
  comment: { pagePath, pageTitle },
  onOpenPage,
}: {
  comment: PreviewCommentDisplay;
  onOpenPage?: (pagePath: string) => void;
}) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Pressable
      disabled={!onOpenPage}
      onPress={onOpenPage ? () => onOpenPage(pagePath) : undefined}
      accessibilityRole={onOpenPage ? "link" : undefined}
      accessibilityLabel={onOpenPage ? `Open ${pagePath} in preview` : undefined}
      className="mb-1.5 max-w-full flex-row items-center gap-1.5 self-start rounded-lg py-1 pr-2 pl-1.5 active:opacity-70"
      style={{ backgroundColor: `${theme.foreground}0f` }}
    >
      <IconWorld size={14} color={theme.mutedForeground} />
      {pageTitle ? (
        <Text numberOfLines={1} className="min-w-0 shrink font-instrument-sans text-xs font-medium" style={{ color: theme.foreground }}>
          {pageTitle}
        </Text>
      ) : null}
      <Text numberOfLines={1} className="min-w-0 shrink text-[11px]" style={{ color: theme.mutedForeground, fontFamily: "monospace" }}>
        {pagePath}
      </Text>
    </Pressable>
  );
}

/** A chat preview comment's snapshot and files, below its text. */
export function PreviewCommentAttachments({ message }: { message: Parameters<typeof previewCommentAttachments>[0] }) {
  const attachments = previewCommentAttachments(message);
  if (attachments.length === 0) return null;
  return (
    <View className="mt-2 -mb-2">
      <UserAttachments attachments={attachments} />
    </View>
  );
}

export function PreviewCommentMeta({
  comment,
  images,
  onOpenPage,
  className,
}: {
  comment: Pick<PreviewCommentDisplay, "pagePath">;
  images: Array<{ url: string; contentType: string | null }>;
  onOpenPage?: (pagePath: string) => void;
  className?: string;
}) {
  const page = <Chip label={comment.pagePath} />;
  return (
    <View className={`mt-1 max-w-full gap-1.5 ${className ?? ""}`}>
      <View className="max-w-full flex-row items-center gap-1.5">
        {onOpenPage ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Open ${comment.pagePath} in preview`}
            hitSlop={8}
            onPress={() => onOpenPage(comment.pagePath)}
            className="min-w-0 shrink active:opacity-70"
          >
            {page}
          </Pressable>
        ) : (
          page
        )}
      </View>
      <UserAttachments attachments={images} />
    </View>
  );
}

function Chip({ label }: { label: string }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View
      className="min-w-0 shrink rounded-md border px-1.5 py-0.5"
      style={{ borderColor: theme.border, backgroundColor: theme.background }}
    >
      <Text numberOfLines={1} className="text-xs" style={{ color: theme.foreground, fontFamily: "monospace" }}>
        {label}
      </Text>
    </View>
  );
}
