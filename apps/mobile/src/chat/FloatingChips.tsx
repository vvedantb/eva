import { useConversation } from "@vvedantb/native-ui/ai";
import type { ReactNode } from "react";
import { View } from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** The row over the end of the transcript, on top of the `ConversationDock`. Touches beside its children reach the messages. */
export function FloatingChips({ onHeight, children }: { onHeight: (height: number) => void; children: ReactNode }) {
  const { dockHeight } = useConversation();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardStickyView
      offset={{ opened: insets.bottom }}
      pointerEvents="box-none"
      style={{ position: "absolute", left: 0, right: 0, bottom: dockHeight }}
    >
      <View pointerEvents="box-none" onLayout={(event) => onHeight(event.nativeEvent.layout.height)}>
        {children}
      </View>
    </KeyboardStickyView>
  );
}
