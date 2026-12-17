import type { PreviewCommentDisplay } from "@eva/shared/previewAnnotationDisplay";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconWorld } from "@tabler/icons-react-native";
import { Pressable, Text, View } from "react-native";
import { UserAttachments } from "@/chat/media/UserAttachments";
import { QuoteCard } from "@/chat/Quotes";
import { useScheme } from "@/ui/theme";

/**
 * A preview comment's page inside its chat bubble, above the note, in the
 * quote card's look, as the web `PreviewCommentPage`. A tap opens that page in
 * the preview (`onOpenPage`).
 */
export function PreviewCommentPage({ pagePath, onOpenPage }: { pagePath: string; onOpenPage?: (pagePath: string) => void }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="mb-2">
      <QuoteCard
        text={pagePath}
        lines={2}
        icon={<IconWorld size={14} color={theme.mutedForeground} />}
        pressLabel={`Open ${pagePath} in preview`}
        onPress={onOpenPage ? () => onOpenPage(pagePath) : undefined}
      />
    </View>
  );
}

/**
 * A preview comment's page chip, then its screenshot and attachments as chat
 * thumbs, under the comment in the comments sheet. The page chip opens that
 * page in the preview (`onOpenPage`).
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
