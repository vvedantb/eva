import { api, type Id } from "@eva/backend";
import { applyIgnoreWhitespace, buildDiffFileEntries, type DiffFileEntry, type ReviewComment } from "@eva/shared";
import { useAction } from "convex/react";
import { useEffect } from "react";
import { z } from "zod";
import { jsonParser, keyedStore, persistedStore } from "@/storage/persistedStore";

export type PrRef = { repoId: Id<"githubRepos">; prNumber: number };

export type CompareRef = {
  repoId: Id<"githubRepos">;
  base: string;
  head: string;
  repoUrl: string;
};

export type DiffRef = PrRef | CompareRef;

const prKey = (ref: DiffRef) => ("prNumber" in ref ? `${ref.repoId}.${ref.prNumber}` : `${ref.repoId}.${ref.base}...${ref.head}`);

type PrDiffPayload = { entries: DiffFileEntry[]; truncated: boolean; repoUrl: string; headSha: string };

export type PrDiffState =
  | { status: "loading" }
  | { status: "error" }
  | ({ status: "ready"; refreshing: boolean } & PrDiffPayload);

type DiffEntry = { state: PrDiffState; loadedAt: number };

const diffs = keyedStore<DiffEntry | null>(null);

const DIFF_FRESH_MS = 2 * 60_000;

export function usePrDiff(pr: DiffRef | null): { state: PrDiffState; reload: () => void } {
  const getPrDiff = useAction(api.github.getPrDiff);
  const getCompareDiff = useAction(api.github.getCompareDiff);
  const key = pr === null ? null : prKey(pr);
  const entry = diffs.useValue(key ?? "");
  const ignoreWhitespace = useIgnoreWhitespace()[0];

  const load = (force: boolean) => {
    if (pr === null || key === null) return;
    const previous = diffs.get(key)?.state;
    const shown = previous?.status === "ready" ? previous : null;
    diffs.set(key, { state: shown === null ? { status: "loading" } : { ...shown, refreshing: true }, loadedAt: Date.now() });
    const read =
      "prNumber" in pr
        ? getPrDiff({ ...pr, force })
        : getCompareDiff({ repoId: pr.repoId, baseSha: pr.base, headSha: pr.head, force }).then((compare) => {
            if (compare.unavailable) throw new Error("Commit not on GitHub yet");
            return { ...compare, repoUrl: pr.repoUrl, headSha: pr.head };
          });
    read.then(
      (payload) =>
        diffs.set(key, {
          state: {
            status: "ready",
            refreshing: false,
            entries: buildDiffFileEntries(payload.diff),
            truncated: payload.truncated,
            repoUrl: payload.repoUrl,
            headSha: payload.headSha,
          },
          loadedAt: Date.now(),
        }),
      () => diffs.set(key, { state: shown === null ? { status: "error" } : { ...shown, refreshing: false }, loadedAt: Date.now() }),
    );
  };

  const loadIfStale = () => {
    const current = key === null ? null : diffs.get(key);
    const fresh = current !== null && (current.state.status === "loading" || Date.now() - current.loadedAt <= DIFF_FRESH_MS);
    if (!fresh) load(false);
  };

  useEffect(() => {
    loadIfStale();
    // oxlint-disable-next-line react/exhaustive-deps
  }, [key]);

  const state = entry?.state ?? { status: "loading" };
  return {
    state:
      state.status === "ready" && ignoreWhitespace ? { ...state, entries: applyIgnoreWhitespace(state.entries) } : state,
    reload: () => load(true),
  };
}

const ignoreWhitespaceStore = persistedStore("prDiffIgnoreWs", false, (raw) => (raw === "true" ? true : raw === "false" ? false : null));

export function useIgnoreWhitespace(): [boolean, (next: boolean) => void] {
  return [ignoreWhitespaceStore.useValue("all"), (next) => ignoreWhitespaceStore.set("all", next)];
}

const viewedPaths = z.array(z.string());

const viewedStore = persistedStore<readonly string[]>("prDiffViewed", [], jsonParser(viewedPaths));

export function useViewedFiles(pr: DiffRef): {
  isViewed: (path: string) => boolean;
  setViewed: (path: string, viewed: boolean) => void;
  count: number;
} {
  const key = prKey(pr);
  const paths = viewedStore.useValue(key);
  return {
    isViewed: (path) => paths.includes(path),
    setViewed: (path, viewed) => {
      const current = viewedStore.get(key);
      const next = viewed ? (current.includes(path) ? current : [...current, path]) : current.filter((entry) => entry !== path);
      viewedStore.set(key, next);
    },
    count: paths.length,
  };
}

export type PendingLineComment = {
  id: string;
  path: string;
  line: number;
  side: "LEFT" | "RIGHT";
  startLine: number | null;
  startSide: "LEFT" | "RIGHT" | null;
  label: string;
  body: string;
  startIndex: number;
  endIndex: number;
  diff: string;
};

export function toReviewComment(comment: PendingLineComment): ReviewComment {
  return {
    id: comment.id,
    filePath: comment.path,
    startIndex: comment.startIndex,
    endIndex: comment.endIndex,
    rangeLabel: comment.label,
    text: comment.body,
    diff: comment.diff,
    anchor: { line: comment.line, side: comment.side, startLine: comment.startLine, startSide: comment.startSide },
  };
}

const pendingComments = keyedStore<readonly PendingLineComment[]>([]);
let nextCommentId = 0;

export function usePendingLineComments(pr: DiffRef | null): {
  comments: readonly PendingLineComment[];
  add: (comment: Omit<PendingLineComment, "id">) => void;
  remove: (id: string) => void;
  clear: () => void;
} {
  const key = pr === null ? "" : prKey(pr);
  const comments = pendingComments.useValue(key);
  return {
    comments,
    add: (comment) => {
      nextCommentId += 1;
      pendingComments.set(key, [...pendingComments.get(key), { ...comment, id: String(nextCommentId) }]);
    },
    remove: (id) =>
      pendingComments.set(
        key,
        pendingComments.get(key).filter((comment) => comment.id !== id),
      ),
    clear: () => pendingComments.set(key, []),
  };
}
