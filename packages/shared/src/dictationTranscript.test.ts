import { describe, expect, test } from "bun:test";
import {
  type DictationTranscript,
  type DictationTranscriptEvent,
  EMPTY_DICTATION_TRANSCRIPT,
  applyDictationEvent,
  dictationTranscriptText,
} from "./dictationTranscript";

type FixturePart = { atMs: number } & DictationTranscriptEvent;

const XAI_NINE_SECOND_UTTERANCE_THEN_SHORT_ONE: FixturePart[] = [
  { atMs: 620, type: "partial", text: "Please refactor" },
  { atMs: 1120, type: "partial", text: "Please refactor the billing" },
  { atMs: 3010, type: "partial", text: "Please refactor the billing page so" },
  { atMs: 3540, type: "partial", text: "it loads" },
  { atMs: 6020, type: "partial", text: "it loads invoices in pages of fifty" },
  { atMs: 6510, type: "partial", text: "and keeps" },
  { atMs: 9030, type: "partial", text: "and keeps the filters when you go back" },
  {
    atMs: 9480,
    type: "final",
    text: "Please refactor the billing page so it loads invoices in pages of fifty and keeps the filters when you go back.",
  },
  { atMs: 11_200, type: "partial", text: "Then open" },
  { atMs: 11_700, type: "final", text: "Then open a PR." },
];

function replay(parts: FixturePart[]) {
  const texts: string[] = [];
  let state: DictationTranscript = EMPTY_DICTATION_TRANSCRIPT;
  for (const part of parts) {
    state = applyDictationEvent(state, part);
    texts.push(dictationTranscriptText(state));
  }
  return texts;
}

describe("dictation transcript", () => {
  test("earlier chunks stay visible while the speaker keeps talking", () => {
    const texts = replay(XAI_NINE_SECOND_UTTERANCE_THEN_SHORT_ONE);
    expect(texts[5]).toBe(
      "Please refactor the billing page so it loads invoices in pages of fifty and keeps",
    );
    expect(texts[6]).toBe(
      "Please refactor the billing page so it loads invoices in pages of fifty and keeps the filters when you go back",
    );
  });

  test("stopping mid-utterance keeps every chunk", () => {
    const texts = replay(XAI_NINE_SECOND_UTTERANCE_THEN_SHORT_ONE.slice(0, 7));
    expect(texts.at(-1)).toContain("Please refactor the billing page so");
    expect(texts.at(-1)).toContain("it loads invoices in pages of fifty");
  });

  test("utterance finals replace chunks and are joined with a space", () => {
    expect(replay(XAI_NINE_SECOND_UTTERANCE_THEN_SHORT_ONE).at(-1)).toBe(
      "Please refactor the billing page so it loads invoices in pages of fifty and keeps the filters when you go back. Then open a PR.",
    );
  });

  test("a rolling window does not repeat overlapping words", () => {
    const texts = replay([
      { atMs: 0, type: "partial", text: "one two three four" },
      { atMs: 500, type: "partial", text: "three four five six" },
    ]);
    expect(texts.at(-1)).toBe("one two three four five six");
  });

  test("an empty final keeps the live text", () => {
    const texts = replay([
      { atMs: 0, type: "partial", text: "keep this" },
      { atMs: 500, type: "final", text: "" },
    ]);
    expect(texts.at(-1)).toBe("keep this");
  });
});
