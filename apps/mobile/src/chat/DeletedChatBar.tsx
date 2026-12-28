import { api, type Id } from "@eva/backend";
import { archiveCopy, deletedChatFilesLine } from "@eva/shared";
import { Button, Text } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { textColor, useScheme } from "@/ui/theme";

/** Takes the place of the message box in a deleted chat. */
export function DeletedChatBar({ sessionId }: { sessionId: Id<"sessions"> }) {
  const scheme = useScheme();
  const insets = useSafeAreaInsets();
  const session = useQuery(api.sessions.getWork, { id: sessionId });
  const restoreSession = useMutation(api.sessions.restoreWork);
  const [restoring, setRestoring] = useState(false);
  const copy = archiveCopy("task");
  const files = session ? deletedChatFilesLine(session) : undefined;

  const restore = async () => {
    setRestoring(true);
    try {
      await restoreSession({ id: sessionId });
    } catch {
      toast.error(copy.unarchiveFailed, { id: "task-unarchive" });
    }
    setRestoring(false);
  };

  return (
    <View className="flex-row items-center gap-3 px-4 pt-3" style={{ paddingBottom: insets.bottom + 12 }}>
      <View className="flex-1">
        <Text className="font-instrument-sans-medium text-sm" style={textColor(scheme)}>
          {copy.state}
        </Text>
        {files ? (
          <Text variant="muted" className="font-instrument-sans text-xs" style={textColor(scheme, "muted")}>
            {files}
          </Text>
        ) : null}
      </View>
      <Button size="sm" variant="secondary" fullWidth={false} loading={restoring} disabled={restoring} onPress={() => void restore()}>
        {copy.restore}
      </Button>
    </View>
  );
}
