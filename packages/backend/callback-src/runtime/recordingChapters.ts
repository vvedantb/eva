import type { RecordingChapter } from "@eva/shared/recordingChapters";
import { redactSecrets } from "@eva/shared/redactSecrets";
import { tryParseJsonObject } from "../utils.js";

const MAX_CHAPTERS = 50;
const MAX_TITLE_LENGTH = 120;

export function chaptersFileName(videoFile: string): string {
  return videoFile.replace(/\.[^.]+$/, "") + ".chapters.jsonl";
}

export function parseRecordingChapters(raw: string): RecordingChapter[] {
  return raw
    .split("\n")
    .flatMap((line): RecordingChapter[] => {
      const { at, title, result } = tryParseJsonObject(line) ?? {};
      if (typeof at !== "number" || at < 0) return [];
      if (typeof title !== "string" || title.trim() === "") return [];
      return [
        {
          at,
          title: redactSecrets(title.trim()).slice(0, MAX_TITLE_LENGTH),
          ...(result === "passed" || result === "failed" ? { result } : {}),
        },
      ];
    })
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_CHAPTERS);
}
