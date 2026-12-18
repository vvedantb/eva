import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  PROJECT_PREVIEW_AUTO_START_LABEL,
  PROJECT_PREVIEW_FAILED_LABEL,
  projectPreviewAutoStart,
  PROJECT_PREVIEW_RETRY_LABEL,
  PROJECT_PREVIEW_START_LABEL,
  projectPreviewPanel,
} from "@eva/shared/projectPreview";
import { IconAlertTriangle, IconWorld } from "@tabler/icons-react-native";
import { Button, CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { useEffect } from "react";
import { ScrollView, Text } from "react-native";
import { previewWakeLink } from "@/chat/chatPreview";
import { useScheme } from "@/ui/theme";

const OPEN_PREVIEW_LABEL = "Open preview";
const COPY_LINK_LABEL = "Copy link";
const READY_TITLE = "The preview is running";

/**
 * A project's Preview tab, as the web `ProjectPreviewTab`: the project branch
 * running in its own sandbox. Off or paused starts by itself
 * (`projectPreviewAutoStart`) and shows Start only when that is off, starting or syncing
 * a spinner, failed the last log lines with Retry (both call
 * `projects.startPreview`), and ready "Open preview" and "Copy link". Both use
 * the stable `project-preview` wake link, as the web tab's Copy link: it wakes
 * or starts the preview before it opens the app. A Done or deleted project has
 * no Start.
 */
export function ProjectPreview({ projectId, canStart }: { projectId: Id<"projects">; canStart: boolean }) {
  const theme = EVA_THEME[useScheme()];
  const view = useQuery(api.projects.getPreview, { projectId });
  const startPreview = useMutation(api.projects.startPreview);

  const start = () => void startPreview({ projectId }).catch(() => toast.error("Couldn't start the preview"));
  const link = previewWakeLink({ kind: "project-preview", id: projectId });
  const open = () => void WebBrowser.openBrowserAsync(link).catch(() => toast.error("Couldn't open the preview"));
  const copy = () => void Clipboard.setStringAsync(link).then(() => toast.success("Link copied"));

  const idlePause = useQuery(api.sandboxIdlePause.getSandboxIdlePauseSettings);
  // The tab is mounted only while it shows.
  const autoStart = view
    ? projectPreviewAutoStart({ state: view.state, canStart, shown: true, idlePauseMode: idlePause?.mode })
    : false;
  useEffect(() => {
    if (autoStart) start();
    // Fires when autoStart turns true; `start` changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  if (view === undefined) return <CenteredSpinner label="Loading preview" />;
  if (view === null) return null;

  const panel = projectPreviewPanel(view.state);
  switch (panel.kind) {
    case "loading":
      return <CenteredSpinner label={panel.label} />;
    case "start":
      if (autoStart) return <CenteredSpinner label={PROJECT_PREVIEW_AUTO_START_LABEL} />;
      return (
        <EmptyState.Root>
          <EmptyState.Icon icon={IconWorld} />
          <EmptyState.Title>{panel.label}</EmptyState.Title>
          {canStart ? (
            <EmptyState.Actions>
              <Button onPress={start}>{PROJECT_PREVIEW_START_LABEL}</Button>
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
                <Button onPress={start}>{PROJECT_PREVIEW_RETRY_LABEL}</Button>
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
          </EmptyState.Actions>
        </EmptyState.Root>
      );
  }
}
