import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id, type SandboxOwner } from "@eva/backend";
import { PREVIEW_WAITING_LABEL, WAKE_EVA_RETRY_LABEL } from "@eva/shared";
import {
  PROJECT_PREVIEW_FAILED_LABEL,
  projectPreviewAutoStart,
  projectPreviewPanel,
} from "@eva/shared/projectPreview";
import { previewWakeUrl } from "@eva/shared/previewWake";
import type { FunctionReturnType } from "convex/server";
import { Button, CenteredSpinner } from "@vvedantb/ui";
import { IconRefresh, IconWorld } from "@tabler/icons-react";
import { useSandboxAnnotationSend } from "@/lib/components/chat/sandboxChatBinding";
import { SandboxAsleepState } from "@/lib/components/sandbox/SandboxAsleepState";
import { SandboxAutoWake } from "@/lib/components/sandbox/SandboxAutoWake";
import type { PreviewMiniPlayerSource } from "@/lib/components/sandbox/previewMiniPlayerStore";
import type { OwnedSession } from "@/lib/components/sandbox/useOwnedSession";
import { useSandboxPreview } from "@/lib/components/sandbox/useSandboxPreview";
import { useHeldQuery } from "@/lib/hooks/useHeldQuery";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { WebPreviewPanel } from "@/routes/_repo/$owner/$repo/sessions/WebPreviewPanel";
import { useProjectChatBinding } from "./ProjectSandboxChatPanel";

type ReadySandbox = NonNullable<
  NonNullable<FunctionReturnType<typeof api.projects.getPreview>>["sandbox"]
>;

type ProjectPreviewMiniPlayer = Omit<
  PreviewMiniPlayerSource,
  "owner" | "sandboxId"
>;

/**
 * The coordinator panel's Preview tab: the project branch running in its own
 * sandbox (`projects.getPreview`), apart from the coordinator and task
 * previews. It looks and wakes as the session Preview tab: the same asleep and
 * waiting screens, the same auto-wake (`SandboxAutoWake` with its cooldown,
 * gated by `projectPreviewAutoStart`) and, once ready, the same
 * `WebPreviewPanel` with its toolbar. `active` while the tab shows; the running
 * app floats in the mini player (`miniPlayer`, back to this tab). Wake and
 * retry call `projects.startPreview`. Failed shows the last log lines and
 * never auto-starts. Copy link and open in new tab use the stable
 * `project-preview` wake link. Preview comments go to Eva's chat. A Done or
 * deleted project has no start.
 */
export function ProjectPreviewTab({
  projectId,
  projectSession,
  canStart,
  active,
  miniPlayer,
}: {
  projectId: Id<"projects">;
  projectSession: OwnedSession;
  canStart: boolean;
  active: boolean;
  miniPlayer: ProjectPreviewMiniPlayer | undefined;
}) {
  const view = useQuery(api.projects.getPreview, { projectId });
  const startPreview = useMutation(api.projects.startPreview);
  const stopPreview = useMutation(api.projects.stopPreview);
  const start = canStart
    ? () =>
        void catchMutationError(
          startPreview({ projectId }),
          "Couldn't start the preview",
          "project-preview-start",
        ).catch(() => undefined)
    : undefined;
  const stop = () =>
    void catchMutationError(
      stopPreview({ projectId }),
      "Couldn't stop the preview",
      "project-preview-stop",
    ).catch(() => undefined);
  const idlePause = useQuery(api.sandboxIdlePause.getSandboxIdlePauseSettings);

  if (view === undefined) return <CenteredSpinner label="Loading preview" />;
  if (view === null) return null;

  const autoStart = projectPreviewAutoStart({
    state: view.state,
    canStart,
    shown: active,
    idlePauseMode: idlePause?.mode,
  });
  const panel = projectPreviewPanel(view.state);
  switch (panel.kind) {
    case "asleep":
      return (
        <>
          {autoStart && start ? (
            <SandboxAutoWake wakeKey={`project-preview:${projectId}`} onWake={start} />
          ) : null}
          <SandboxAsleepState
            icon={IconWorld}
            label={panel.label}
            wake={{ onStartSandbox: start, isSandboxStarting: panel.starting }}
          />
        </>
      );
    case "waiting":
      return <SandboxAsleepState icon={IconWorld} label={panel.label} />;
    case "failed":
      return (
        <div className="flex h-full min-h-0 flex-col items-center justify-center gap-3 p-4">
          <p className="text-sm text-destructive">
            {PROJECT_PREVIEW_FAILED_LABEL}
          </p>
          <pre className="max-h-80 w-full max-w-3xl overflow-auto rounded-surface bg-surface-secondary p-3 font-mono text-xs text-muted-foreground whitespace-pre-wrap">
            {panel.logTail}
          </pre>
          {start ? (
            <Button size="sm" variant="secondary" onClick={start}>
              <IconRefresh className="h-4 w-4" />
              {WAKE_EVA_RETRY_LABEL}
            </Button>
          ) : null}
        </div>
      );
    case "ready":
      return view.sandbox?.sandboxId ? (
        <ProjectPreviewFrame
          projectId={projectId}
          sandbox={view.sandbox}
          sandboxId={view.sandbox.sandboxId}
          projectSession={projectSession}
          active={active}
          miniPlayer={miniPlayer}
          onStop={start ? stop : undefined}
        />
      ) : (
        <SandboxAsleepState icon={IconWorld} label={PREVIEW_WAITING_LABEL} />
      );
  }
}

function ProjectPreviewFrame({
  projectId,
  sandbox,
  sandboxId,
  projectSession,
  active,
  miniPlayer,
  onStop,
}: {
  projectId: Id<"projects">;
  sandbox: ReadySandbox;
  sandboxId: string;
  projectSession: OwnedSession;
  active: boolean;
  miniPlayer: ProjectPreviewMiniPlayer | undefined;
  onStop: (() => void) | undefined;
}) {
  const owner: SandboxOwner = { kind: "session", sessionId: sandbox.sessionId };
  const annotation = useSandboxAnnotationSend(
    useProjectChatBinding(projectId, projectSession),
    sandbox.repoId,
  );
  const preview = useSandboxPreview({
    owner,
    sandboxId,
    isActive: true,
    previewOpen: active,
    repoId: sandbox.repoId,
    devPort: sandbox.devPort ?? undefined,
  });
  const viewState = useHeldQuery(api.sandboxPanes.getViewState, { owner });
  const setPreviewPath = useMutation(api.sandboxPanes.setPreviewPath);
  const tasksWorking = useQuery(api.projects.tasksWorking, { projectId });

  return (
    <WebPreviewPanel
      isActive
      isShown={active}
      sandboxId={sandboxId}
      previewInfo={preview.previewInfo}
      isLoading={preview.isLoading}
      error={preview.error}
      iframeKey={preview.iframeKey}
      onRefresh={preview.reloadPreview}
      onRestartProxy={preview.restartProxy}
      port={preview.effectivePort}
      onPortChange={preview.setPort}
      pathStorageKey={[
        "eva",
        "project-preview",
        projectId,
        "preview-path",
        preview.effectivePort,
      ].join(":")}
      toolCallParentId={sandbox.sessionId}
      path={viewState === undefined ? undefined : (viewState?.previewPath ?? "/")}
      onPathChange={(path) => void setPreviewPath({ owner, path })}
      annotation={annotation}
      evaWorking={tasksWorking === true}
      onStop={onStop}
      miniPlayer={miniPlayer && { ...miniPlayer, owner }}
      externalHrefForPath={(path) =>
        previewWakeUrl(window.location.origin, {
          kind: "project-preview",
          id: projectId,
          port: preview.effectivePort,
          path,
        })
      }
    />
  );
}
