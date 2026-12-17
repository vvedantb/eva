import type { PreviewCommentDisplay } from "@eva/shared/previewAnnotationDisplay";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Pressable, Text, View } from "react-native";
import { UserAttachments } from "@/chat/media/UserAttachments";
import { useScheme } from "@/ui/theme";

/**
 * The line under a preview comment's bubble, as the web `PreviewCommentMeta`:
 * its page and element chips (the comments sheet's chip look; no element chip
 * when there is a screenshot), then its screenshot and attachments as chat thumbs. The page chip opens that page in
 * the preview (`onOpenPage`).
 */
export function PreviewCommentMeta({
  comment,
  images,
  onOpenPage,
  className,
}: {
  comment: PreviewCommentDisplay;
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
        {comment.element !== null ? <Chip label={comment.element} /> : null}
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
