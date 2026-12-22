import { useState } from "react";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { toast } from "@vvedantb/ui";
import {
  acceptAttachmentFiles,
  contentTypeForUpload,
} from "@/lib/components/attachments/attachmentMeta";
import { useUploadBlobs } from "@/lib/components/attachments/useUploadBlobs";
import { withMutationToast } from "@/lib/utils/mutationToast";

export function useAddTaskFiles(taskId: Id<"sessions">) {
  const attachments = useQuery(api.sessions.listAttachments, { sessionId: taskId });
  const addAttachments = useMutation(api.sessions.addAttachments);
  const uploadBlobs = useUploadBlobs();
  const [isUploading, setIsUploading] = useState(false);

  const add = async (files: File[]) => {
    if (attachments === undefined || isUploading) return;
    const accepted = acceptAttachmentFiles(files, attachments.length);
    if (accepted.length === 0) return;
    setIsUploading(true);
    const uploaded = await uploadBlobs(
      accepted.map((file) => ({
        blob: file,
        contentType: contentTypeForUpload(
          { mediaType: file.type, filename: file.name },
          file.type,
        ),
      })),
    );
    const storageIds = uploaded.filter(
      (id): id is Id<"_storage"> => id !== null,
    );
    if (storageIds.length < accepted.length) {
      toast.error("Some files failed to upload and were left off.");
    }
    if (storageIds.length > 0) {
      await withMutationToast(
        addAttachments({ sessionId: taskId, storageIds }),
        storageIds.length === 1 ? "File added" : "Files added",
        "Couldn't add files",
        "task-file-add",
      ).catch(() => undefined);
    }
    setIsUploading(false);
  };

  return { add, isUploading };
}
