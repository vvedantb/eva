import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  PROJECT_PREVIEW_FAILED_LABEL,
  projectPreviewAutoStart,
  projectPreviewPanel,
} from "@eva/shared/projectPreview";
import { WAKE_EVA_LABEL, WAKE_EVA_RETRY_LABEL } from "@eva/shared";
import { IconAlertTriangle, IconWorld } from "@tabler/icons-react-native";
import { Button, CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
// eslint-disable-next-line no-restricted-imports -- landing on the tab is the wake trigger, not an event
import { useEffect } from "react";
import { ScrollView, Text } from "react-native";
import { previewWakeLink } from "@/chat/chatPreview";
import { useScheme } from "@/ui/theme";

const OPEN_PREVIEW_LABEL = "Open preview";
const COPY_LINK_LABEL = "Copy link";
const STOP_LABEL = "Stop";
const READY_TITLE = "The preview is running";

/**
 * A project's Preview tab, as the web `ProjectPreviewTab`: the project branch
 * running in its own sandbox, with the session Preview tab's screens and
 * labels. Off or paused shows "Wake up Eva" and starts by itself
 * (`projectPreviewAutoStart`), starting disables the button, syncing shows
 * the waiting title, failed the last log lines with a retry button (wake and
 * retry call `projects.startPreview`), and ready "Open preview", "Copy link" and "Stop" (`projects.stopPreview`: it stays stopped, no auto-start, until Wake up Eva). Both use
 * the stable `project-preview` wake link, as the web tab's Copy link: it wakes
 * or starts the preview before it opens the app. A Done or deleted project
 * has no wake button.
 */
export function ProjectPreview({ projectId, canStart }: { projectId: Id<"projects">; canStart: boolean }) {
  const theme = EVA_THEME[useScheme()];
  const view = useQuery(api.projects.getPreview, { projectId });
  const startPreview = useMutation(api.projects.startPreview);

  const stopPreview = useMutation(api.projects.stopPreview);
  const stop = () => void stopPreview({ projectId }).catch(() => toast.error("Couldn't stop the preview"));
  const start = () => void startPreview({ projectId }).catch(() => toast.error("Couldn't start the preview"));
  const link = previewWakeLink({ kind: "project-preview", id: projectId });
  const open = () => void WebBrowser.openBrowserAsync(link).catch(() => toast.error("Couldn't open the preview"));
  const copy = () => void Clipboard.setStringAsync(link).then(() => toast.success("Link copied"));

  const idlePause = useQuery(api.sandboxIdlePause.getSandboxIdlePauseSettings);
  const autoStart = view
    ? projectPreviewAutoStart({ state: view.state, canStart, shown: true, idlePauseMode: idlePause?.mode })
    : false;
  useEffect(() => {
    if (autoStart) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fires when autoStart turns true
  }, [autoStart]);

  if (view === undefined) return <CenteredSpinner label="Loading preview" />;
  if (view === null) return null;

  const panel = projectPreviewPanel(view.state);
  switch (panel.kind) {
    case "waiting":
      return (
        <EmptyState.Root>
          <EmptyState.Icon icon={IconWorld} />
          <EmptyState.Title>{panel.label}</EmptyState.Title>
        </EmptyState.Root>
      );
    case "asleep":
      return (
        <EmptyState.Root>
          <EmptyState.Icon icon={IconWorld} />
          <EmptyState.Title>{panel.label}</EmptyState.Title>
          {canStart ? (
            <EmptyState.Actions>
              <Button onPress={start} disabled={panel.starting}>
                {panel.starting ? "Starting..." : WAKE_EVA_LABEL}
              </Button>
            </EmptyState.Actions>
          ) : null}
        </EmptyState.Root>
      );
    case "failed":
      return (
        <ScrollView contentContainerStyle={{ gap: 12, padding: 16 }}>
          <EmptyState.Root>
            <EmptyState.Icon icon={IconAlertTriangle} />
            <EmptyState.Title>{PROJECT_PREVIEW_FAILED_LABEL}</EmptyState.Title>
            {canStart ? (
              <EmptyState.Actions>
                <Button onPress={start}>{WAKE_EVA_RETRY_LABEL}</Button>
              </EmptyState.Actions>
            ) : null}
          </EmptyState.Root>
          <Text
            selectable
            className="rounded-2xl p-3 font-mono text-xs"
            style={{ color: theme.mutedForeground, backgroundColor: theme.secondary, lineHeight: 18 }}
          >
            {panel.logTail}
          </Text>
        </ScrollView>
      );
    case "ready":
      return (
        <EmptyState.Root>
          <EmptyState.Icon icon={IconWorld} />
          <EmptyState.Title>{READY_TITLE}</EmptyState.Title>
          <EmptyState.Actions>
            <Button onPress={open}>{OPEN_PREVIEW_LABEL}</Button>
            <Button variant="secondary" onPress={copy}>
              {COPY_LINK_LABEL}
            </Button>
            {canStart ? (
              <Button variant="secondary" onPress={stop}>
                {STOP_LABEL}
              </Button>
            ) : null}
          </EmptyState.Actions>
        </EmptyState.Root>
      );
  }
}
