import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { tempId } from "@vvedantb/server";
import { AnnotationCommentCard } from "@/lib/components/previewComments/AnnotationCommentCard";
import { HostedPreviewCommentsDrawer } from "@/routes/_repo/$owner/$repo/sessions/_components/HostedPreviewComments";
import type { PreviewComment } from "@/lib/components/previewComments/PreviewCommentCard";
import { readPreviewToolbarTheme } from "@/routes/_repo/$owner/$repo/sessions/_utils/previewToolbarTheme";

/**
 * The real preview card and comments drawer, with fixed data. `pnpm
 * preview:parity` measures them here and compares them with the copies the
 * proxy injects into a direct sandbox link (`packages/backend/preview-
 * annotation-src`). Keep the data in step with `scripts/preview-parity.mjs`.
 * Dev only.
 */
export const Route = createFileRoute("/dev/preview-parity")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) {
      throw redirect({ to: "/" });
    }
  },
  component: PreviewParity,
});

Reflect.set(window, "evaPreviewParity", { readTheme: readPreviewToolbarTheme });

const NOW = Date.now();

const COMMENTS: PreviewComment[] = [
  {
    kind: "message",
    id: tempId("messages"),
    author: "Ruth",
    replies: 0,
    replierIds: [],
    feedback: "Give this button more padding and a darker blue",
    element: "<button.btn-primary>",
    pagePath: "/",
    timestamp: NOW - 120_000,
    attachments: [],
    reply: {
      status: "done",
      excerpt:
        "I increased the padding to 14px 24px and changed the background to blue-700.",
    },
  },
  {
    kind: "message",
    id: tempId("messages"),
    author: "Ruth",
    replies: 0,
    replierIds: [],
    feedback: "Make the heading smaller",
    element: "<h1.title>",
    pagePath: "/",
    timestamp: NOW - 3_600_000,
    attachments: [],
    reply: { status: "working" },
  },
  {
    kind: "queued",
    id: tempId("queuedMessages"),
    author: "Ruth",
    feedback: "Add a cancel button next to Save",
    element: "<div.actions>",
    pagePath: "/",
    timestamp: NOW - 30_000,
    attachments: [],
  },
];

function PreviewParity() {
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  return (
    <div className="min-h-screen p-6">
      <iframe
        ref={setFrame}
        title="Preview"
        className="fixed top-2 left-[440px] h-[520px] w-[900px] border-0"
      />
      <AnnotationCommentCard
        cardRef={() => {}}
        position={{ left: 24, top: 24 }}
        repoId={undefined}
        onSubmit={() => {}}
        onCancel={() => {}}
        isSubmitting={false}
      />
      {frame ? (
        <HostedPreviewCommentsDrawer
          iframeElement={frame}
          repoId={undefined}
          comments={COMMENTS}
          detached={new Set()}
          focus={null}
          previewPath="/"
          onView={() => {}}
          onOpenPage={() => {}}
          onSelectElement={() => {}}
          onClose={() => {}}
        />
      ) : null}
    </div>
  );
}
