/**
 * Folds AI SDK streaming-transcription parts into the text a dictation shows.
 *
 * xAI STT (via AI Gateway) splits one long utterance into ~3 s chunks. Each
 * `transcript-partial` carries only the current chunk, and chunk finals also
 * arrive as `transcript-partial`. Only the `transcript-final` at the end of the
 * utterance restates the whole utterance. So a partial that does not continue
 * the live text starts a new chunk: lock the old text instead of replacing it.
 */
export type DictationTranscript = {
  utteranceFinals: readonly string[];
  lockedChunks: readonly string[];
  live: string;
};

export type DictationTranscriptEvent =
  | { type: "delta"; delta: string }
  | { type: "partial"; text: string }
  | { type: "final"; text: string };

export const EMPTY_DICTATION_TRANSCRIPT: DictationTranscript = {
  utteranceFinals: [],
  lockedChunks: [],
  live: "",
};

function words(text: string) {
  return text.split(/\s+/).filter((word) => word.length > 0);
}

function normalizeWord(word: string) {
  return word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function rollingWindowOverlapWords(previous: string[], next: string[]) {
  const max = Math.min(previous.length, next.length);
  for (let count = max; count > 0; count--) {
    let matches = true;
    for (let i = 0; i < count; i++) {
      const a = normalizeWord(previous[previous.length - count + i] ?? "");
      const b = normalizeWord(next[i] ?? "");
      if (a !== b) {
        matches = false;
        break;
      }
    }
    if (matches) return count;
  }
  return 0;
}

function sameFirstWord(previous: string[], next: string[]) {
  const first = previous[0];
  const nextFirst = next[0];
  if (first === undefined || nextFirst === undefined) return true;
  return normalizeWord(first) === normalizeWord(nextFirst);
}

function applyPartial(
  state: DictationTranscript,
  text: string,
): DictationTranscript {
  const next = words(text);
  if (next.length === 0) return state;
  const previous = words(state.live);
  if (sameFirstWord(previous, next)) return { ...state, live: text };
  const kept = previous.slice(0, previous.length - rollingWindowOverlapWords(previous, next));
  return {
    ...state,
    lockedChunks:
      kept.length > 0 ? [...state.lockedChunks, kept.join(" ")] : state.lockedChunks,
    live: text,
  };
}

export function applyDictationEvent(
  state: DictationTranscript,
  event: DictationTranscriptEvent,
): DictationTranscript {
  switch (event.type) {
    case "delta":
      return { ...state, live: state.live + event.delta };
    case "partial":
      return applyPartial(state, event.text);
    case "final": {
      const text =
        event.text.trim() ||
        dictationTranscriptText({ ...state, utteranceFinals: [] });
      return {
        utteranceFinals: text ? [...state.utteranceFinals, text] : state.utteranceFinals,
        lockedChunks: [],
        live: "",
      };
    }
  }
}

/** All dictated text, one space between finals, chunks and live text. */
export function dictationTranscriptText(state: DictationTranscript) {
  return [...state.utteranceFinals, ...state.lockedChunks, state.live]
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(" ");
}
