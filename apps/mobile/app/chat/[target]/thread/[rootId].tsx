import { api } from "@eva/backend";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { CenteredSpinner, KeyboardAvoidingView } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useIsFocused, useLocalSearchParams } from "expo-router";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { chatPreviewOpener } from "@/chat/chatPreview";
import { ThreadFollowButton } from "@/chat/ThreadFollowButton";
import { ThreadComposer, ThreadPosts } from "@/chat/ThreadView";
import { useAppActive } from "@/ui/appState";
import { chatHref } from "@/ui/screenTabs";

/** A reply thread, full screen: the shared thread posts and composer under the native header, with Follow. */
export default function ReplyThreadScreen() {
  const { target, rootId } = useLocalSearchParams<{ target: string; rootId: string }>();
  const insets = useSafeAreaInsets();
  const chat = useQuery(api.chats.get, { target });
  const focused = useIsFocused();
  const appActive = useAppActive();
  const openPreviewPage = chat ? chatPreviewOpener(chat) : undefined;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }}>
      <RouterStackPageHeader
        title="Replies"
        fallbackHref={chatHref(target)}
        headerRight={<ThreadFollowButton rootId={rootId} />}
      />
      {chat === undefined ? (
        <CenteredSpinner label="Loading thread" />
      ) : (
        <>
          <ScrollView className="flex-1" contentContainerClassName="px-4 py-3">
            <ThreadPosts rootId={rootId} active={focused && appActive} onOpenPage={openPreviewPage} />
          </ScrollView>
          <View className="px-3 pt-2" style={{ paddingBottom: Math.max(insets.bottom, 8) }}>
            <ThreadComposer key={rootId} rootId={rootId} repoId={chat?.repoId} />
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}
