import { previewCommentAttachments } from "@eva/shared/attachmentLabels";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { PreviewCommentStatus } from "@eva/shared/previewComments";
import { IconWorld } from "@tabler/icons-react-native";
import { toast } from "@vvedantb/native-ui/toast";
import { Pressable, Text, View } from "react-native";
import { UserAttachments } from "@/chat/media/UserAttachments";
import { useScheme } from "@/ui/theme";

/** A comment's status before its time, inside that text. A tap says what it means. */
export function CommentStatusLabel({ status }: { status: PreviewCommentStatus }) {
  return (
    <>
      <Text accessibilityRole="button" accessibilityHint={status.hint} onPress={() => toast(status.hint, { id: "comment-status" })}>
        {status.label}
      </Text>
      {" · "}
    </>
  );
}

export function PreviewCommentPage({
  comment: { pagePath, pageTitle },
  onOpenPage,
}: {
  comment: { pagePath: string; pageTitle?: string | undefined };
  onOpenPage?: ((pagePath: string) => void) | undefined;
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
