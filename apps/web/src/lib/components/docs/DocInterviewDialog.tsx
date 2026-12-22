import {
  useEffect,
  useEffectEvent,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useStreamingActivity } from "@/lib/hooks/useStreamingActivity";
import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import {
  ActivityTasks,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Spinner,
  Textarea,
  getSpeechRecognition,
  useSpeechRecognition,
  tokenTransition,
  ConfirmSkipHint,
  skipConfirmTitle,
  useRequestConfirm,
  ListEnter,
} from "@vvedantb/ui";
import { AnimatePresence, m } from "motion/react";
import {
  IconTrash,
  IconMicrophone,
  IconPlayerStop,
  IconArrowRight,
  IconRefresh,
} from "@tabler/icons-react";
import { MultipleChoiceQuestion } from "@/lib/components/plan/MultipleChoiceQuestion";
import { ChatMessage } from "@/lib/components/plan/ChatMessage";
import { parseActivitySteps } from "@eva/shared/parseActivitySteps";
import {
  docInterviewPhase,
  NO_DOC_INTERVIEW_REQUEST,
  reduceDocInterviewRequest,
} from "@eva/shared/docInterview";
import {
  docInterviewAnswers,
  parseDocInterviewReply,
} from "@eva/shared/docAuthoring";
import {
  catchMutationError,
  mutationError,
  withMutationToast,
} from "@/lib/utils/mutationToast";

type Doc = NonNullable<FunctionReturnType<typeof api.docs.get>>;

type AnswerRecord = { question: string; answer: string };

interface DocInterviewDialogProps {
  doc: Doc;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  readOnly?: boolean;
}

export function DocInterviewDialog({
  doc,
  open,
  onOpenChange,
  readOnly,
}: DocInterviewDialogProps) {
  const addMessage = useMutation(api.docs.addInterviewMessage);
  const clearInterview = useMutation(api.docs.clearInterview);
  const startDocInterview = useMutation(
    api.docInterviewWorkflow.startInterview,
  );
  const startDocGenerate = useMutation(api.docInterviewWorkflow.startGenerate);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [request, dispatch] = useReducer(
    reduceDocInterviewRequest,
    NO_DOC_INTERVIEW_REQUEST,
  );
  const [confirmClear, setConfirmClear] = useState(false);
  const { request: requestConfirm } = useRequestConfirm();
  const [dictation, setDictation] = useState("");
  const hasSpeech = !!getSpeechRecognition();
  const { isListening, toggle: toggleSpeech } =
    useSpeechRecognition(setDictation);

  const streaming = useStreamingActivity(
    open && !readOnly ? doc._id : undefined,
  );

  const messages = doc.interviewHistory ?? [];

  const answers: AnswerRecord[] = docInterviewAnswers(messages);

  const phase = docInterviewPhase(
    messages,
    request,
    doc.activeWorkflowId !== undefined,
  );

  const runStep = (
    step: "ask" | "generate",
    previousAnswers: AnswerRecord[],
    through: number,
  ) => {
    dispatch({ type: "sent", through });
    const args = { docId: doc._id, docTitle: doc.title, previousAnswers };
    return (
      step === "ask"
        ? catchMutationError(
            startDocInterview(args),
            "Couldn't ask the next question",
            "doc-interview-ask",
          )
        : catchMutationError(
            startDocGenerate(args),
            "Couldn't generate the document",
            "doc-interview-generate",
          )
    ).catch(() => dispatch({ type: "failed", through, step }));
  };

  const followServer = useEffectEvent(() => {
    if (readOnly) return;
    if (phase.kind === "generated") onOpenChange(false);
    if (phase.kind === "ready") {
      void runStep("generate", answers, messages.length);
    }
  });
  const askFirstQuestion = useEffectEvent(() => {
    if (open && !readOnly && phase.kind === "empty") void runStep("ask", [], 0);
  });
  useEffect(() => {
    followServer();
  }, [phase.kind]);
  useEffect(() => {
    askFirstQuestion();
  }, [open, phase.kind]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleAnswer = async (answer: string) => {
    if (phase.kind !== "question") return;
    const { question } = phase.question;
    const through = messages.length + 1;
    dispatch({ type: "sent", through });

    setDictation("");
    if (isListening) toggleSpeech("");
    const updatedAnswers = [...answers, { question, answer }];
    try {
      await addMessage({ id: doc._id, role: "user", content: answer });
    } catch {
      mutationError("Couldn't send your answer", "doc-interview-answer");
      dispatch({ type: "reset" });
      return;
    }
    await runStep("ask", updatedAnswers, through);
  };

  const handleDictationSubmit = () => {
    if (dictation.trim()) handleAnswer(dictation.trim());
  };

  const handleClear = async () => {
    await withMutationToast(
      clearInterview({ id: doc._id }),
      "Interview cleared",
      "Couldn't clear interview",
      "doc-interview-clear",
    );
    dispatch({ type: "reset" });
    setConfirmClear(false);
  };

  const questionCount = messages.filter((m) => m.role === "assistant").length;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[calc(100vw-2rem)] w-full max-h-[95dvh] flex flex-col sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>
              {readOnly ? "Interview History" : "Interview"}: {doc.title}
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto scrollbar space-y-3 p-2 sm:p-3">
            {messages.length === 0 && readOnly && (
              <p className="text-sm text-muted-foreground text-center py-8">
                No interview history yet.
              </p>
            )}
            {messages.map((message, i) => {
              let body: ReactNode;
              if (message.role === "assistant") {
                if (!message.content) {
                  const steps = parseActivitySteps(streaming?.currentActivity);
                  body = steps ? (
                    <ActivityTasks steps={steps} isStreaming />
                  ) : (
                    <ChatMessage
                      role="assistant"
                      content={streaming?.currentActivity || "Starting..."}
                      isStreaming
                    />
                  );
                } else {
                  const reply = parseDocInterviewReply(message.content);
                  if (reply.kind === "question") {
                    body = (
                      <ChatMessage
                        role="assistant"
                        content={reply.question.question}
                        logs={message.activityLog}
                      />
                    );
                  } else if (reply.kind === "generated") {
                    body = (
                      <ChatMessage
                        role="assistant"
                        content="Generated description, requirements, and user flows."
                      />
                    );
                  } else if (reply.kind === "error") {
                    body = (
                      <ChatMessage
                        role="assistant"
                        content="Something went wrong."
                      />
                    );
                  } else {
                    body = (
                      <ChatMessage
                        role="assistant"
                        content={reply.kind === "text" ? reply.text : message.content}
                        logs={message.activityLog}
                      />
                    );
                  }
                }
              } else {
                body = (
                  <ChatMessage
                    role="user"
                    content={message.content}
                    userId={message.userId}
                  />
                );
              }
              return (
                <ListEnter key={`msg-${i}`} index={i} fast>
                  {body}
                </ListEnter>
              );
            })}
            <div ref={messagesEndRef} />
          </div>

          {!readOnly && (
            <div className="space-y-3 pt-2 border-t border-border">
              <AnimatePresence mode="wait" initial={false}>
                {phase.kind === "question" ? (
                  <m.div
                    key="question"
                    className="space-y-3"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={tokenTransition.fast}
                  >
                    <MultipleChoiceQuestion
                      question={phase.question.question}
                      options={phase.question.options}
                      onAnswer={handleAnswer}
                      isLoading={false}
                      questionNumber={questionCount}
                    />
                    {hasSpeech && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <div className="h-px flex-1 bg-border" />
                          <span className="text-xs text-muted-foreground">
                            or describe in your own words
                          </span>
                          <div className="h-px flex-1 bg-border" />
                        </div>
                        <div className="flex gap-2">
                          <Textarea
                            value={dictation}
                            onChange={(e) => setDictation(e.target.value)}
                            placeholder={
                              isListening
                                ? "Listening..."
                                : "Click the mic or type here..."
                            }
                            rows={2}
                            className="text-sm bg-card flex-1"
                          />
                          <div className="flex flex-col gap-1">
                            <Button
                              size="icon"
                              variant={
                                isListening ? "destructive" : "secondary"
                              }
                              aria-label={
                                isListening
                                  ? "Stop dictation"
                                  : "Dictate an answer"
                              }
                              onClick={() => toggleSpeech(dictation)}
                                className="size-10 sm:size-8"
                            >
                              {isListening ? (
                                <IconPlayerStop size={14} aria-hidden />
                              ) : (
                                <IconMicrophone size={14} aria-hidden />
                              )}
                            </Button>
                            <Button
                              size="icon"
                              variant="default"
                              aria-label="Send answer"
                              onClick={handleDictationSubmit}
                              disabled={!dictation.trim()}
                              className="size-10 sm:size-8"
                            >
                              <IconArrowRight size={14} aria-hidden />
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </m.div>
                ) : phase.kind === "failed" ? (
                  <m.div
                    key="failed"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={tokenTransition.fast}
                  >
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void runStep(phase.step, answers, messages.length)
                      }
                    >
                      <IconRefresh className="w-4 h-4 mr-1" />
                      Retry
                    </Button>
                  </m.div>
                ) : phase.kind === "working" &&
                  !messages.some(
                    (msg) => msg.role === "assistant" && !msg.content,
                  ) ? (
                  <m.div
                    key="thinking"
                    className="flex gap-3 items-center"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={tokenTransition.fast}
                  >
                    <Spinner size="sm" />
                    <span className="text-sm text-muted-foreground">
                      Thinking...
                    </span>
                  </m.div>
                ) : null}
              </AnimatePresence>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  Questions: {questionCount}
                </span>
                <Button
                  size="sm"
                  variant="destructive"
                  title={skipConfirmTitle("Clear")}
                  onClick={(event) =>
                    requestConfirm(
                      () => setConfirmClear(true),
                      () => {
                        void handleClear();
                      },
                      event,
                    )
                  }
                  disabled={phase.kind === "working" || messages.length === 0}
                >
                  <IconTrash size={16} />
                  Clear
                  <ConfirmSkipHint />
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={confirmClear} onOpenChange={setConfirmClear}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Clear interview?</DialogTitle>
            <DialogDescription>
              This will permanently delete all interview questions and answers.
              This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfirmClear(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleClear}>
              Clear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
