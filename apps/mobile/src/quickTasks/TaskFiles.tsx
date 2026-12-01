import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconFile, IconPaperclip, IconPhoto } from "@tabler/icons-react-native";
import {
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { UserAttachments } from "@/chat/media/UserAttachments";
import { useAttachments } from "@/chat/useAttachments";
import { useScheme } from "@/ui/theme";

/**
 * A task's "Files", as the web `TaskAttachments`: the attached images and
 * files (a thumb opens the viewer, a file chip shows its text), each with a
 * remove "x" that confirms first (the stored file is deleted for good), and
 * "Attach files", which opens the composer's menu (Attach files, Add photos)
 * and attaches each upload at once (`agentTasks.addAttachments`); the task's
 * next run hands them to the agent. A read-only task only shows the files.
 */
export function TaskFiles({ taskId, readOnly }: { taskId: Id<"agentTasks">; readOnly: boolean }) {
  const theme = EVA_THEME[useScheme()];
  const attachments = useQuery(api.agentTasks.listAttachments, { taskId });
  const addAttachments = useMutation(api.agentTasks.addAttachments);
  const removeAttachment = useMutation(api.agentTasks.removeAttachment);
  const [pending, setPending] = useState<{ storageId: Id<"_storage">; label: string } | null>(null);
  const picker = useAttachments({
    existing: attachments?.length ?? 0,
    onUploaded: (storageId) => {
      addAttachments({ taskId, storageIds: [storageId] }).then(
        () => toast.success("File added", { id: "task-file-add" }),
        () => toast.error("Couldn't add files", { id: "task-file-add" }),
      );
    },
  });

  if (attachments === undefined) return null;
  const shown = attachments.flatMap((entry) => (entry.url ? [{ url: entry.url, contentType: entry.contentType, storageId: entry.storageId }] : []));
  const remove = (storageId: Id<"_storage">) => {
    removeAttachment({ taskId, storageId }).then(
      () => toast.success("File removed", { id: "task-file-remove" }),
      () => toast.error("Couldn't remove file", { id: "task-file-remove" }),
    );
  };

  return (
    <View className="mt-4 gap-2">
      {shown.length > 0 ? (
        <>
          <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.mutedForeground, fontWeight: "500" }}>
            Files
          </Text>
          <UserAttachments
            attachments={shown}
            onRemove={
              readOnly
                ? undefined
                : (url, label) => {
                    const file = shown.find((entry) => entry.url === url);
                    if (file) setPending({ storageId: file.storageId, label });
                  }
            }
          />
        </>
      ) : null}
      {readOnly ? null : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Attach files"
              disabled={picker.uploading}
              className="min-h-11 flex-row items-center gap-1.5 self-start rounded-lg active:opacity-70"
              style={{ opacity: picker.uploading ? 0.6 : 1 }}
            >
              <IconPaperclip size={14} color={theme.mutedForeground} />
              <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                {picker.uploading ? "Uploading…" : "Attach files"}
              </Text>
            </Pressable>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem icon={IconFile} onSelect={() => void picker.pickFiles()}>
              Attach files
            </DropdownMenuItem>
            <DropdownMenuItem icon={IconPhoto} onSelect={() => void picker.pick()}>
              Add photos
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title="Remove file"
        description={`Are you sure you want to remove ${pending?.label ?? "this file"} from this task? The file is deleted from storage. This action cannot be undone.`}
        confirmLabel="Remove"
        variant="destructive"
        onConfirm={() => {
          if (pending) remove(pending.storageId);
        }}
      />
    </View>
  );
}
