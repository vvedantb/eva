import { api, type Id } from "@eva/backend";
import { DEFAULT_PREVIEW_PORT } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  PROJECT_PREVIEW_FAILED_LABEL,
  PROJECT_PREVIEW_RETRY_LABEL,
  PROJECT_PREVIEW_START_LABEL,
  projectPreviewPanel,
} from "@eva/shared/projectPreview";
import { IconAlertTriangle, IconWorld } from "@tabler/icons-react-native";
import { Button, CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation, useQuery } from "convex/react";
import * as WebBrowser from "expo-web-browser";
import { ScrollView, Text } from "react-native";
import { useScheme } from "@/ui/theme";

const OPEN_PREVIEW_LABEL = "Open preview";
const READY_TITLE = "The preview is running";

/**
 * A project's Preview tab, as the web `ProjectPreviewTab`: the project branch
 * running in its own sandbox. Off or paused shows Start, starting or syncing
 * a spinner, failed the last log lines with Retry (both call
 * `projects.startPreview`), and ready "Open preview", which opens the signed
 * preview URL in the in-app browser, as a chat's "Open preview" does. The URL
 * comes from `sandbox.getPreviewUrl` on the preview's sandbox, as the web tab's. A Done or deleted project has no Start.
 */
export function ProjectPreview({ projectId, canStart }: { projectId: Id<"projects">; canStart: boolean }) {
  const theme = EVA_THEME[useScheme()];
  const view = useQuery(api.projects.getPreview, { projectId });
  const startPreview = useMutation(api.projects.startPreview);
  const getPreviewUrl = useAction(api.sandbox.getPreviewUrl);

  const start = () => void startPreview({ projectId }).catch(() => toast.error("Couldn't start the preview"));
  const sandbox = view?.sandbox;
  const open = () => {
    if (!sandbox?.sandboxId) return;
    void getPreviewUrl({
      sandboxId: sandbox.sandboxId,
      port: sandbox.devPort ?? DEFAULT_PREVIEW_PORT,
      repoId: sandbox.repoId,
    })
      .then((preview) => WebBrowser.openBrowserAsync(preview.url))
      .catch(() => toast.error("Couldn't open the preview"));
  };

  if (view === undefined) return <CenteredSpinner label="Loading preview" />;
  if (view === null) return null;

  const panel = projectPreviewPanel(view.state);
  switch (panel.kind) {
    case "loading":
      return <CenteredSpinner label={panel.label} />;
    case "start":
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
          </EmptyState.Actions>
        </EmptyState.Root>
      );
  }
}
