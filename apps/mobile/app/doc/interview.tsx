import { api } from "@eva/backend";
import {
  currentDocInterviewQuestion,
  docInterviewAnswers,
  parseDocInterviewReply,
} from "@eva/shared/docAuthoring";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconMessageChatbot, IconTrash } from "@tabler/icons-react-native";
import { ChoiceQuestion } from "@vvedantb/native-ui/ai";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { Button, CenteredSpinner, ConfirmDialog, EmptyState, Spinner } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useLocalSearchParams, useRouter } from "expo-router";
// oxlint-disable-next-line no-restricted-imports -- the interview workflow appends rows on the server (a live query): "generated" closes the screen and "ready" chains generation, and no local handler sees either.
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LiveActivityStatus } from "@/chat/AssistantMessage";
import { useScheme } from "@/ui/theme";

type Doc = NonNullable<FunctionReturnType<typeof api.docs.get>>;
type InterviewMessage = NonNullable<Doc["interviewHistory"]>[number];

/**
 * A document's interview, as the web `DocInterviewDialog` on a phone screen
 * (`/doc/interview?docId=…&repo=…`, `&history=1` for Interview History, read
 * only). Opening an empty interview asks the first question; each answer
 * (an option, or "Other..." in your own words) is saved and the next question
 * asked; when Eva has enough it writes the description, requirements and user
 * flows (`docInterviewWorkflow.startGenerate`) and the screen closes. The
 * footer counts the questions and clears the interview behind the web confirm.
 */
export default function DocInterviewScreen() {
  const params = useLocalSearchParams<{ docId: string; repo?: string; history?: string }>();
  const readOnly = params.history === "1";
  const repos = useQuery(api.githubRepos.list, {});
  const repo = repos?.find((candidate) => candidate._id === params.repo);
  const docs = useQuery(api.docs.list, repo ? { repoId: repo._id } : "skip");
  const listed = docs?.find((candidate) => candidate._id === params.docId);
  const doc = useQuery(api.docs.get, listed ? { id: listed._id } : "skip");
  const header = (
    <RouterStackPageHeader
      title={readOnly ? "Interview History" : "Interview"}
      fallbackHref={{ pathname: "/doc/[docId]", params: { docId: params.docId, repo: params.repo ?? "" } }}
    />
  );
  if (!doc) {
    return (
      <View className="flex-1">
        {header}
        {(repos !== undefined && !repo) || (docs !== undefined && !listed) ? (
          <EmptyState icon={IconMessageChatbot} title="Document not found" description="It was deleted, or you no longer have access." />
        ) : (
          <CenteredSpinner label="Loading interview" />
        )}
      </View>
    );
  }
  return (
    <View className="flex-1">
      {header}
      <Interview doc={doc} readOnly={readOnly} />
    </View>
  );
}

function Interview({ doc, readOnly }: { doc: Doc; readOnly: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = EVA_THEME[useScheme()];
  const addMessage = useMutation(api.docs.addInterviewMessage);
  const clearInterview = useMutation(api.docs.clearInterview);
  const startInterview = useMutation(api.docInterviewWorkflow.startInterview);
  const startGenerate = useMutation(api.docInterviewWorkflow.startGenerate);
  const streaming = useQuery(api.streaming.get, readOnly ? "skip" : { entityId: doc._id });
  const [asking, setAsking] = useState(false);
  const [generateRequestedFor, setGenerateRequestedFor] = useState<number | null>(null);
  const [kickedOff, setKickedOff] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const messages = doc.interviewHistory ?? [];
  const answers = docInterviewAnswers(messages);
  const last = messages[messages.length - 1];
  const lastReply = last?.role === "assistant" && last.content ? parseDocInterviewReply(last.content) : null;

  const ask = (previousAnswers: { question: string; answer: string }[]) => {
    setAsking(true);
    startInterview({ docId: doc._id, docTitle: doc.title, previousAnswers })
      .catch(() => toast.error("Couldn't ask the next question", { id: "doc-interview-ask" }))
      .then(() => setAsking(false));
  };

  const kickOff = () => {
    if (readOnly || kickedOff) return;
    setKickedOff(true);
    if (messages.length === 0) ask([]);
  };

  /* eslint-disable no-effect/no-event-handler, no-effect/no-derived-state -- the interview workflow appends rows on the server (a live query): "generated" closes the screen and "ready" chains generation, and no local handler sees either (as the web `DocInterviewDialog`). */
  useEffect(() => {
    if (readOnly || !lastReply) return;
    if (lastReply.kind === "generated") {
      router.back();
      return;
    }
    if (lastReply.kind !== "ready" || generateRequestedFor === messages.length) return;
    setGenerateRequestedFor(messages.length);
    startGenerate({ docId: doc._id, docTitle: doc.title, previousAnswers: answers }).catch(() => {
      toast.error("Couldn't generate the document", { id: "doc-interview-generate" });
      setGenerateRequestedFor(null);
    });
  }, [lastReply?.kind, messages.length]);
  /* eslint-enable no-effect/no-event-handler, no-effect/no-derived-state */

  const submit = async (picked: Record<string, string>) => {
    const question = currentDocInterviewQuestion(messages);
    const answer = question ? (picked[question.question] ?? "") : "";
    if (!answer.trim()) return;
    try {
      await addMessage({ id: doc._id, role: "user", content: answer });
    } catch {
      toast.error("Couldn't send your answer", { id: "doc-interview-answer" });
      return;
    }
    ask([...answers, { question: question?.question ?? "", answer }]);
  };

  const clear = () => {
    clearInterview({ id: doc._id })
      .then(() => toast.success("Interview cleared", { id: "doc-interview-clear" }))
      .catch(() => toast.error("Couldn't clear interview", { id: "doc-interview-clear" }));
    setKickedOff(false);
    setGenerateRequestedFor(null);
  };

  const question = readOnly ? null : currentDocInterviewQuestion(messages);
  const waiting = last?.role === "user" || (last?.role === "assistant" && !last.content);
  const showQuestion = question !== null && !waiting && !asking && generateRequestedFor !== messages.length;
  const thinking = !readOnly && !showQuestion && (asking || waiting || generateRequestedFor === messages.length || (kickedOff && messages.length === 0));
  const questionCount = messages.filter((message) => message.role === "assistant").length;

  return (
    <View className="flex-1" onLayout={kickOff}>
      <ScrollView className="flex-1" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
        <Text className="font-instrument-sans-semibold text-base" style={{ color: theme.foreground, fontWeight: "600" }}>
          {doc.title}
        </Text>
        {messages.length === 0 && readOnly ? (
          <Text className="font-instrument-sans py-8 text-center text-sm" style={{ color: theme.mutedForeground }}>
            No interview history yet.
          </Text>
        ) : null}
        {messages.map((message, index) => (
          <InterviewBubble key={`msg-${index}`} message={message} activity={streaming?.currentActivity} />
        ))}
        {thinking && !messages.some((message) => message.role === "assistant" && !message.content) ? (
          <View className="flex-row items-center gap-3">
            <Spinner size="sm" />
            <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
              Thinking...
            </Text>
          </View>
        ) : null}
      </ScrollView>
      {readOnly ? null : (
        <View className="gap-3 px-4 pt-2" style={{ paddingBottom: insets.bottom + 12, borderTopWidth: 1, borderColor: theme.border }}>
          {showQuestion && question ? (
            <ChoiceQuestion
              key={`q-${questionCount}`}
              questions={[{ question: question.question, header: "", multiSelect: false, options: question.options }]}
              buttonWeight="semibold"
              onSubmit={submit}
            />
          ) : null}
          <View className="flex-row items-center justify-between">
            <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
              Questions: {questionCount}
            </Text>
            <Button
              size="sm"
              variant="destructive"
              fullWidth={false}
              disabled={asking || messages.length === 0}
              leftIcon={<IconTrash size={16} color={theme.destructiveForeground} />}
              onPress={() => setConfirmClear(true)}
            >
              Clear
            </Button>
          </View>
        </View>
      )}
      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Clear interview?"
        description="This will permanently delete all interview questions and answers. This cannot be undone."
        confirmLabel="Clear"
        variant="destructive"
        onConfirm={clear}
      />
    </View>
  );
}

function InterviewBubble({ message, activity }: { message: InterviewMessage; activity: string | undefined }) {
  const theme = EVA_THEME[useScheme()];
  if (message.role === "user") {
    return (
      <View className="max-w-[85%] self-end rounded-2xl px-3 py-2" style={{ backgroundColor: theme.secondary }}>
        <Text className="font-instrument-sans text-sm" style={{ color: theme.foreground }}>
          {message.content}
        </Text>
      </View>
    );
  }
  if (!message.content) return <LiveActivityStatus activityLog={activity} />;
  const reply = parseDocInterviewReply(message.content);
  const text =
    reply.kind === "question"
      ? reply.question.question
      : reply.kind === "generated"
        ? "Generated description, requirements, and user flows."
        : reply.kind === "error"
          ? "Something went wrong."
          : reply.kind === "text"
            ? reply.text
            : message.content;
  return (
    <Text className="font-instrument-sans text-sm" style={{ color: theme.foreground }}>
      {text}
    </Text>
  );
}

