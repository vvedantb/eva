import { IconMessage } from "@tabler/icons-react";
import { Surface, ListEnter } from "@vvedantb/ui";
import { QuoteCard } from "@/lib/components/chat/QuoteCard";
import {
  parseCitationSegments,
  type CitationMessageSegment,
} from "@eva/shared/assistantCitation";
import { usePendingCitations } from "@/lib/contexts/PendingCitationsContext";
import {
  MarkdownMentionText,
  PlainMarkdownText,
} from "@/lib/components/chat/MarkdownMentionText";
import type { ChatRepo } from "@/lib/components/chat/chatBodyUtils";
import {
  parseReviewCommentSegments,
  type ReviewCommentMessageSegment,
} from "@eva/shared";

interface ReviewCommentMessageProps {
  text: string;
  repo?: ChatRepo;
}

const BODY_CLASS = "text-sm wrap-anywhere";

function MessageText({ text, repo }: { text: string; repo?: ChatRepo }) {
  if (!repo) return <PlainMarkdownText text={text} className={BODY_CLASS} />;
  return (
    <MarkdownMentionText
      text={text}
      repoBasePath={repo.basePath}
      repoId={repo.id}
      className={BODY_CLASS}
      atKind="user"
    />
  );
}

function ReviewCommentCard({
  filePath,
  rangeLabel,
  text,
  repo,
}: {
  filePath: string;
  rangeLabel: string;
  text: string;
  repo?: ChatRepo;
}) {
  return (
    <Surface density="tight" className="space-y-2">
      <div className="space-y-1">
        <div className="text-xs font-medium text-foreground">{filePath}</div>
        <div className="text-2xs text-muted-foreground">{rangeLabel}</div>
      </div>
      {text.length > 0 ? <MessageText text={text} repo={repo} /> : null}
    </Surface>
  );
}

function CitationCard({
  messageId,
  text,
  comment,
  repo,
}: {
  messageId: string;
  text: string;
  comment: string;
  repo?: ChatRepo;
}) {
  const citations = usePendingCitations();
  return (
    <div className="space-y-2">
      <QuoteCard
        text={text}
        onShow={citations ? () => citations.reveal(messageId) : undefined}
      />
      {comment.length > 0 ? <MessageText text={comment} repo={repo} /> : null}
    </div>
  );
}

export function ReviewCommentMessage({
  text,
  repo,
}: ReviewCommentMessageProps) {
  const parsed = parseReviewCommentSegments(text).flatMap<
    ReviewCommentMessageSegment | CitationMessageSegment
  >((segment) =>
    segment.kind === "text"
      ? parseCitationSegments(segment.text).map((part) => ({
          ...part,
          id: `${segment.id}:${part.id}`,
        }))
      : [segment],
  );
  const segments = [
    ...parsed.filter((segment) => segment.kind === "citation"),
    ...parsed.filter((segment) => segment.kind !== "citation"),
  ];
  const hasCards = segments.some((segment) => segment.kind !== "text");

  if (!hasCards) return <MessageText text={text} repo={repo} />;

  return (
    <div className="flex flex-col gap-4">
      {segments.map((segment, index) =>
        segment.kind === "text" ? (
          segment.text.trim().length > 0 ? (
            <MessageText key={segment.id} text={segment.text} repo={repo} />
          ) : null
        ) : segment.kind === "citation" ? (
          <ListEnter key={segment.id} index={index} fast>
            <CitationCard
              messageId={segment.messageId}
              text={segment.text}
              comment={segment.comment}
              repo={repo}
            />
          </ListEnter>
        ) : (
          <ListEnter key={segment.comment.id} index={index} fast>
            <div className="flex items-start gap-2">
              <IconMessage className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <ReviewCommentCard
                filePath={segment.comment.filePath}
                rangeLabel={segment.comment.rangeLabel}
                text={segment.comment.text}
                repo={repo}
              />
            </div>
          </ListEnter>
        ),
      )}
    </div>
  );
}
