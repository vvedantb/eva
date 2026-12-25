import { api, type Doc } from "@eva/backend";
import { runVideoView, type AutomationRun } from "@eva/shared/automations";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconCheck, IconPlayerStop, IconSparkles, IconVideo } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { toast } from "@vvedantb/native-ui/toast";
import { InlineVideo } from "@vvedantb/native-ui/video";
import { useMutation } from "convex/react";
import { Text, View } from "react-native";
import { LiveActivityStatus } from "@/chat/AssistantMessage";
import { useStreamingActivity } from "@/chat/useStreamingActivity";
import { useScheme } from "@/ui/theme";

type RunId = AutomationRun["_id"];

export function RunVideo({ automation, run }: { automation: Doc<"automations">; run: AutomationRun }) {
  const theme = EVA_THEME[useScheme()];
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
        <View className="gap-2">
          <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
            {`No video: ${view.error}`}
          </Text>
          <MakeVideoButton runId={run._id} label="Try again" />
        </View>
      );
    case "shown":
      return (
        <View className="gap-2">
          <InlineVideo url={view.url} accessibilityLabel="Play the report video" />
          <View className="flex-row flex-wrap items-center gap-2">
            {view.whatsNew === "add" ? <WhatsNewButton runId={run._id} published /> : null}
            {view.whatsNew === "added" ? (
              <>
                <View className="flex-row items-center gap-1">
                  <IconCheck size={12} color={theme.mutedForeground} />
                  <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                    In What's New
                  </Text>
                </View>
                <WhatsNewButton runId={run._id} published={false} />
              </>
            ) : (
              <MakeVideoButton runId={run._id} label="Make again" />
            )}
          </View>
        </View>
      );
  }
}

function MakeVideoButton({ runId, label }: { runId: RunId; label: string }) {
  const theme = EVA_THEME[useScheme()];
  const makeVideo = useMutation(api.automations.makeRunVideo);
  return (
    <Button
      size="sm"
      fullWidth={false}
      variant="outline"
      leftIcon={<IconVideo size={14} color={theme.foreground} />}
      onPress={() => makeVideo({ runId }).catch(() => toast.error("Couldn't start the video"))}
    >
      {label}
    </Button>
  );
}

function WhatsNewButton({ runId, published }: { runId: RunId; published: boolean }) {
  const theme = EVA_THEME[useScheme()];
  const setPublished = useMutation(api.automations.setRunVideoPublished);
  return (
    <Button
      size="sm"
      fullWidth={false}
      variant={published ? "primary" : "outline"}
      leftIcon={published ? <IconSparkles size={14} color={theme.primaryForeground} /> : undefined}
      onPress={() =>
        setPublished({ runId, published }).catch(() =>
          toast.error(published ? "Couldn't add the video" : "Couldn't remove the video"),
        )
      }
    >
      {published ? "Add to What's New" : "Remove"}
    </Button>
  );
}

function VideoInProgress({ runId }: { runId: RunId }) {
  const theme = EVA_THEME[useScheme()];
  const stopVideo = useMutation(api.automations.stopRunVideo);
  const streaming = useStreamingActivity(`automation-run-${runId}`);
  return (
    <View className="gap-2">
      <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
        Making the video
      </Text>
      <LiveActivityStatus activityLog={streaming?.currentActivity} />
      <Button
        size="sm"
        fullWidth={false}
        variant="outline"
        leftIcon={<IconPlayerStop size={14} color={theme.foreground} />}
        onPress={() => stopVideo({ runId }).catch(() => toast.error("Couldn't stop the video"))}
      >
        Stop
      </Button>
    </View>
  );
}
