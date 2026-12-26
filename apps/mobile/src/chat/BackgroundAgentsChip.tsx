import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { api, type Id } from "@eva/backend";
import {
  BACKGROUND_AGENT_STOP_FAILED,
  backgroundAgentStatusLine,
  backgroundAgentStopCopy,
  backgroundAgentsLabel,
  backgroundAgentTitle,
  isVisibleBackgroundAgent,
} from "@eva/shared/backgroundAgents";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconPlayerStop, IconRobot } from "@tabler/icons-react-native";
import { Button, ConfirmDialog } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Text, View } from "react-native";
import { FooterSheet } from "@/chat/ComposerFooter";
import { type ChipBlurTarget, GlassChip } from "@/chat/GlassChip";
import { useScheme } from "@/ui/theme";

export function useVisibleBackgroundAgents(chatId: Id<"sessionChats"> | undefined) {
  const hideBackgroundChips = useSimpleViewPart("backgroundChips");
  const chat = useQuery(api.sessionChats.get, chatId && !hideBackgroundChips ? { chatId } : "skip");
  return (chat?.backgroundAgents ?? []).filter(isVisibleBackgroundAgent);
}

export function BackgroundAgentsChip({
  chatId,
  readOnly,
  blurTarget,
}: {
  chatId: Id<"sessionChats"> | undefined;
  readOnly: boolean;
  blurTarget: ChipBlurTarget;
}) {
  const theme = EVA_THEME[useScheme()];
  const agents = useVisibleBackgroundAgents(chatId);
  const requestStop = useMutation(api.sessionWorkflow.requestStopBackgroundAgent);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<{ toolUseId: string; title: string } | null>(null);

  const copy = backgroundAgentStopCopy(target?.title);
  const stopDialog = (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(next) => {
        if (!next) setTarget(null);
      }}
      title={copy.title}
      description={copy.description}
      confirmLabel={copy.confirmLabel}
      variant="destructive"
      onConfirm={() => {
        if (chatId && target) requestStop({ chatId, toolUseId: target.toolUseId }).catch(() => toast.error(BACKGROUND_AGENT_STOP_FAILED));
      }}
    />
  );
  if (!chatId || agents.length === 0) return stopDialog;

  return (
    <>
      <GlassChip
        icon={IconRobot}
        label={backgroundAgentsLabel(agents.length)}
        accessibilityLabel={`Background: ${backgroundAgentsLabel(agents.length)}`}
        onPress={() => setOpen(true)}
        blurTarget={blurTarget}
        testID="background-agents-chip"
      />
      <FooterSheet open={open && agents.length > 0} onOpenChange={setOpen} title="Background agents">
        {agents.map((agent) => {
          const title = backgroundAgentTitle(agent);
          return (
            <View key={agent.toolUseId} className="min-h-14 flex-row items-center gap-3 px-2 py-2">
              <IconRobot size={18} color={theme.mutedForeground} />
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
                  {title}
                </Text>
                <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                  {backgroundAgentStatusLine(agent)}
                </Text>
              </View>
              {readOnly ? null : (
                <Button
                  size="sm"
                  fullWidth={false}
                  variant="outline"
                  leftIcon={<IconPlayerStop size={14} color={theme.foreground} />}
                  onPress={() => {
                    setOpen(false);
                    setTarget({ toolUseId: agent.toolUseId, title });
                  }}
                >
                  Stop
                </Button>
              )}
            </View>
          );
        })}
      </FooterSheet>
      {stopDialog}
    </>
  );
}
