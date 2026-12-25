import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Doc } from "@eva/backend";
import { runVideoView, type AutomationRun } from "@eva/shared/automations";
import { parseActivitySteps } from "@eva/shared/parseActivitySteps";
import { ActivityTasks, Button, Spinner } from "@vvedantb/ui";
import {
  IconCheck,
  IconPlayerStop,
  IconSparkles,
  IconVideo,
} from "@tabler/icons-react";
import { ReportVideo } from "@/lib/components/ReportVideo";
import { useStreamingActivity } from "@/lib/hooks/useStreamingActivity";
import { catchMutationError } from "@/lib/utils/mutationToast";

type RunId = AutomationRun["_id"];

export function RunVideoPanel({
  automation,
  run,
}: {
  automation: Doc<"automations">;
  run: AutomationRun;
}) {
  const view = runVideoView(automation, run);
  switch (view.kind) {
    case "none":
      return null;
    case "missing":
      return <MakeVideoButton runId={run._id} label="Make video" />;
    case "making":
      return <VideoInProgress runId={run._id} />;
    case "failed":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 text-sm text-muted-foreground">
            No video: {view.error}
          </p>
          <MakeVideoButton runId={run._id} label="Try again" />
        </div>
      );
    case "shown":
      return (
        <div className="max-w-2xl space-y-2">
          <ReportVideo url={view.url} />
          <div className="flex flex-wrap items-center gap-2">
            {view.whatsNew === "add" ? (
              <WhatsNewButton runId={run._id} published />
            ) : null}
            {view.whatsNew === "added" ? (
              <>
                <span className="inline-flex items-center gap-1 text-xs text-success">
                  <IconCheck size={12} />
                  In What&apos;s New
                </span>
                <WhatsNewButton runId={run._id} published={false} />
              </>
            ) : (
              <MakeVideoButton runId={run._id} label="Make again" />
            )}
          </div>
        </div>
      );
  }
}

function MakeVideoButton({ runId, label }: { runId: RunId; label: string }) {
  const makeVideo = useMutation(api.automations.makeRunVideo);
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() =>
        void catchMutationError(
          makeVideo({ runId }),
          "Couldn't start the video",
          "automation-video",
        )
      }
    >
      <IconVideo size={14} />
      {label}
    </Button>
  );
}

function WhatsNewButton({
  runId,
  published,
}: {
  runId: RunId;
  published: boolean;
}) {
  const setPublished = useMutation(api.automations.setRunVideoPublished);
  return (
    <Button
      size="sm"
      variant={published ? "default" : "ghost"}
      onClick={() =>
        void catchMutationError(
          setPublished({ runId, published }),
          published ? "Couldn't add the video" : "Couldn't remove the video",
          "automation-video",
        )
      }
    >
      {published ? (
        <>
          <IconSparkles size={14} />
          Add to What&apos;s New
        </>
      ) : (
        "Remove"
      )}
    </Button>
  );
}

function VideoInProgress({ runId }: { runId: RunId }) {
  const stopVideo = useMutation(api.automations.stopRunVideo);
  const streaming = useStreamingActivity(`automation-run-${runId}`);
  const steps = streaming?.currentActivity
    ? parseActivitySteps(streaming.currentActivity)
    : null;
  return (
    <div className="space-y-2 rounded-surface bg-surface-secondary p-3">
      <div className="flex items-center gap-2">
        <Spinner />
        <p className="flex-1 text-sm font-medium">Making the video</p>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            void catchMutationError(
              stopVideo({ runId }),
              "Couldn't stop the video",
              "automation-video",
            )
          }
        >
          <IconPlayerStop size={14} />
          Stop
        </Button>
      </div>
      {steps ? <ActivityTasks steps={steps} isStreaming /> : null}
    </div>
  );
}
