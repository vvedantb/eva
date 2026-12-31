import {
  placeTurnNotes,
  type MidTurnSend,
  type TurnNote,
} from "@eva/shared/messagingChat";
import { parseActivitySteps } from "@eva/shared/parseActivitySteps";
import {
  Markdown,
  Message,
  MessageContent,
  type ActivityStep,
} from "@vvedantb/ui";
import { AssistantQuestionRecord } from "@/lib/components/chat/_components/AssistantQuestionCards";
import { CHAT_MARKDOWN_COMPONENTS } from "@/lib/components/chat/ChatMarkdownLink";

/** The updates the agent posted during a turn, in messaging-style chat. */
export function TurnNotes({ notes }: { notes: TurnNote<ActivityStep>[] }) {
  if (notes.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {notes.map((note) =>
        note.kind === "question" ? (
          <AssistantQuestionRecord key={note.key} step={note.step} />
        ) : (
          <Markdown
            key={note.key}
            mode={note.live ? "streaming" : "static"}
            components={CHAT_MARKDOWN_COMPONENTS}
          >
            {note.text}
          </Markdown>
        ),
      )}
    </div>
  );
}

/** The updates the agent had posted when it read this message, drawn above it. */
export function NotesAbove({
  messageId,
  activity,
  sends,
}: {
  messageId: string;
  activity: string | undefined;
  sends: MidTurnSend[];
}) {
  const placed = placeTurnNotes(parseActivitySteps(activity) ?? [], sends);
  const notes = placed.before.get(messageId) ?? [];
  if (notes.length === 0) return null;
  return (
    <Message from="assistant">
      <MessageContent className="px-1 py-2">
        <TurnNotes notes={notes} />
      </MessageContent>
    </Message>
  );
}
