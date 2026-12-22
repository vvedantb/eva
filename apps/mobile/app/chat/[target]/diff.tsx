import { api } from "@eva/backend";
import { prNumberFromGithubUrl } from "@eva/shared";
import { IconAlertTriangle, IconGitPullRequest } from "@tabler/icons-react-native";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { type Href, useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { DiffOptions } from "@/diff/DiffOptions";
import { PrDiffGate, PrFileDiff } from "@/diff/PrFileDiff";
import { usePrDiff } from "@/diff/prDiffStore";

export default function DiffScreen() {
  const { target, file } = useLocalSearchParams<{ target: string; file?: string }>();
  const router = useRouter();
  const chat = useQuery(api.chats.get, { target });
  const prNumber = chat?.prUrl === undefined ? undefined : prNumberFromGithubUrl(chat.prUrl);
  const pr = chat?.repoId === undefined || prNumber === undefined ? null : { repoId: chat.repoId, prNumber };
  const { state, reload } = usePrDiff(pr);

  const fallbackHref: Href = { pathname: "/chat/[target]", params: { target } };

  if (pr === null) {
    return (
      <View className="flex-1">
        <RouterStackPageHeader title="Diff" fallbackHref={fallbackHref} />
        {chat === undefined ? (
          <CenteredSpinner label="Loading chat" />
        ) : chat === null ? (
          <EmptyState icon={IconAlertTriangle} title="Chat not found" description="It was deleted, or you no longer have access." />
        ) : (
          <EmptyState icon={IconGitPullRequest} title="No pull request yet" />
        )}
      </View>
    );
  }

  return (
    <View className="flex-1">
      <RouterStackPageHeader
        title="Diff"
        fallbackHref={fallbackHref}
        headerRight={<DiffOptions pr={pr} refreshing={state.status === "ready" && state.refreshing} onRefresh={reload} />}
      />
      <PrDiffGate state={state}>
        {(diff) => (
          <PrFileDiff pr={pr} diff={diff} path={file} onPathChange={(path) => router.setParams({ file: path })} commentable />
        )}
      </PrDiffGate>
    </View>
  );
}
