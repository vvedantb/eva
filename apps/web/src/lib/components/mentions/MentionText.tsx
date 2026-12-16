import { Fragment, type ReactNode } from "react";
import { MarkdownLink } from "@vvedantb/ui";
import { MENTION_CHIP_CLASS, SKILL_CHIP_CLASS } from "./mentionChipStyles";
import { CHIP_TOKEN_REGEX, chipKindOfToken } from "@eva/shared";
import { LINK_URL_SOURCE } from "./linkUrls";

interface MentionMatch {
  label: string;
  id: string;
  /** `#` for a data chip; `@` for a person, Eva or an older data chip. */
  prefix: "@" | "#";
}

interface SkillMatch {
  label: string;
  id: string;
}

interface MentionTextProps {
  text: string;
  className?: string;
  as?: "p" | "span";
  renderMention?: (match: MentionMatch, key: number) => ReactNode;
  renderSkill?: (match: SkillMatch, key: number) => ReactNode;
  renderLink?: (url: string, key: number) => ReactNode;
}

interface PlainSegment {
  kind: "text";
  value: string;
}

interface MentionSegmentMatch {
  kind: "mention";
  match: MentionMatch;
}

interface SkillSegmentMatch {
  kind: "skill";
  match: SkillMatch;
}

interface LinkSegmentMatch {
  kind: "link";
  url: string;
}

type Segment =
  | PlainSegment
  | MentionSegmentMatch
  | SkillSegmentMatch
  | LinkSegmentMatch;

function parseSegments(text: string): Segment[] {
  const combined = new RegExp(
    `${CHIP_TOKEN_REGEX.source}|${LINK_URL_SOURCE}`,
    "g",
  );

  const segments: Segment[] = [];
  let cursor = 0;

  for (const match of text.matchAll(combined)) {
    const start = match.index;
    if (start === undefined) continue;
    if (start > cursor) {
      segments.push({ kind: "text", value: text.slice(cursor, start) });
    }

    const token = match[0];
    const chipKind = chipKindOfToken(token);
    const label = match[2];
    const id = match[3];
    if (chipKind === null || label === undefined || id === undefined) {
      segments.push({ kind: "link", url: token });
    } else if (chipKind === "slash") {
      segments.push({ kind: "skill", match: { label, id } });
    } else {
      segments.push({
        kind: "mention",
        match: { label, id, prefix: chipKind === "hash" ? "#" : "@" },
      });
    }

    cursor = start + token.length;
  }

  if (cursor < text.length) {
    segments.push({ kind: "text", value: text.slice(cursor) });
  }

  return segments;
}

const defaultRenderMention = (match: MentionMatch, key: number): ReactNode => (
  <span key={key} className={MENTION_CHIP_CLASS}>
    {match.prefix}
    {match.label}
  </span>
);

const defaultRenderSkill = (match: SkillMatch, key: number): ReactNode => (
  <span key={key} className={SKILL_CHIP_CLASS}>
    /{match.label}
  </span>
);

const defaultRenderLink = (url: string, key: number): ReactNode => (
  <MarkdownLink key={key} href={url}>
    {url}
  </MarkdownLink>
);

export function MentionText({
  text,
  className,
  as: Tag = "p",
  renderMention = defaultRenderMention,
  renderSkill = defaultRenderSkill,
  renderLink = defaultRenderLink,
}: MentionTextProps) {
  const segments = parseSegments(text);

  return (
    <Tag
      className={
        className ??
        "text-sm text-foreground whitespace-pre-wrap wrap-break-word"
      }
    >
      {segments.map((segment, i) => {
        if (segment.kind === "text") {
          return <Fragment key={i}>{segment.value}</Fragment>;
        }
        if (segment.kind === "mention") {
          return renderMention(segment.match, i);
        }
        if (segment.kind === "skill") {
          return renderSkill(segment.match, i);
        }
        return renderLink(segment.url, i);
      })}
    </Tag>
  );
}
