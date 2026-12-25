import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@eva/backend";
import { patchLoadedQuery } from "@vvedantb/server";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
  Button,
  Surface,
  Markdown,
} from "@vvedantb/ui";
import { IconSparkles } from "@tabler/icons-react";
import dayjs from "dayjs";
import { ReportVideo } from "@/lib/components/ReportVideo";
import {
  useDevChangelogPreview,
  useDevPreviewSearchKey,
} from "@/lib/dev/preview";

export function ChangelogDialog() {
  const [dismissedPreviewKey, setDismissedPreviewKey] = useState<string | null>(
    null,
  );
  const previewSearchKey = useDevPreviewSearchKey();
  const isPreview = useDevChangelogPreview();
  const forceShow = isPreview && dismissedPreviewKey !== previewSearchKey;
  const changelog = useQuery(api.changelog.getLatestChangelog);

  const dismiss = useMutation(
    api.changelog.dismissChangelog,
  ).withOptimisticUpdate((localStore) => {
    patchLoadedQuery(
      localStore,
      api.changelog.getLatestChangelog,
      {},
      (current) => current && { ...current, show: false },
    );
  });

  if (!changelog) return null;
  if (!changelog.show && !forceShow) return null;

  const weekLabel = dayjs(changelog.publishedAt).format("MMM D, YYYY");

  function handleDismiss() {
    if (isPreview) {
      setDismissedPreviewKey(previewSearchKey);
      return;
    }
    void dismiss();
  }

  return (
    <Dialog open>
      <DialogContent
        hideCloseButton
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
        className="max-w-2xl"
      >
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10">
              <IconSparkles className="size-4 text-primary" />
            </div>
            <div>
              <DialogTitle>What&apos;s New</DialogTitle>
              <DialogDescription>Week of {weekLabel}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <DialogBody>
          <div className="max-h-[60dvh] overflow-y-auto">
            {changelog.videoUrl ? (
              <ReportVideo url={changelog.videoUrl} className="mb-3" />
            ) : null}
            <Surface>
              <Markdown className="text-sm">{changelog.content}</Markdown>
            </Surface>
          </div>
        </DialogBody>

        <DialogFooter>
          <Button onClick={handleDismiss}>Yes, I&apos;ve read this</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
