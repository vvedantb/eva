import { useEffect, useRef, useState } from "react";
import { useAction } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import {
  fileCacheKey,
  type LoadedPayload,
  type ViewerState,
} from "../_utils/-fileViewerState";
import { mediaFileForPath } from "../_utils/-fileViewerMedia";

interface UseSandboxFileContentsArgs {
  sandboxId: string | undefined;
  repoId: Id<"githubRepos">;
  isActive: boolean;
  filePath: string;
}

export interface SandboxFileContentsApi {
  state: ViewerState;
  revision: number;
  refresh: () => void;
  install: (content: string) => void;
}

const fileCache = new Map<string, LoadedPayload>();

export function useSandboxFileContents({
  sandboxId,
  repoId,
  isActive,
  filePath,
}: UseSandboxFileContentsArgs): SandboxFileContentsApi {
  const readSandboxFile = useAction(api.sandbox.readSandboxFile);
  const readSandboxMediaFile = useAction(api.sandbox.readSandboxMediaFile);
  const [refreshKey, setRefreshKey] = useState(0);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<ViewerState>(() => {
    if (!filePath || !sandboxId || !isActive) return { kind: "empty" };
    return (
      fileCache.get(fileCacheKey(sandboxId, filePath)) ?? { kind: "empty" }
    );
  });
  const loadedFor = useRef<string>("");
  const shown = useRef({ key: "", read: 0 });

  useEffect(() => {
    if (!filePath) {
      setState({ kind: "empty" });
      loadedFor.current = "";
      return;
    }
    if (!sandboxId || !isActive) {
      setState({ kind: "not_running" });
      loadedFor.current = "";
      return;
    }

    const key = fileCacheKey(sandboxId, filePath);
    const { read } = shown.current;
    shown.current = { key, read };
    const attempt = `${key} ${refreshKey}`;
    if (attempt === loadedFor.current) return;
    loadedFor.current = attempt;

    const cached = fileCache.get(key);
    setState(cached ?? { kind: "loading" });

    const replaced = () => shown.current.read !== read;
    void (async () => {
      try {
        const media = mediaFileForPath(filePath);
        if (media) {
          const res = await readSandboxMediaFile({
            sandboxId,
            repoId,
            path: filePath,
          });
          if (replaced()) return;
          if (res.status === "ok") {
            const payload: LoadedPayload = {
              kind: "media",
              media,
              dataUrl: `data:${media.mimeType};base64,${res.base64}`,
            };
            fileCache.set(key, payload);
            setState(payload);
            setRevision((n) => n + 1);
          } else {
            fileCache.delete(key);
            if (res.status === "too_large") {
              setState({ kind: "too_large", size: res.size });
            } else {
              setState({ kind: res.status });
            }
          }
          return;
        }

        const res = await readSandboxFile({
          sandboxId,
          repoId,
          path: filePath,
        });
        if (replaced()) return;
        if (res.status === "ok") {
          const payload: LoadedPayload = {
            kind: "loaded",
            content: res.content,
            truncated: res.truncated,
          };
          fileCache.set(key, payload);
          setState(payload);
          setRevision((n) => n + 1);
        } else {
          fileCache.delete(key);
          setState({ kind: res.status });
        }
      } catch (err) {
        if (replaced()) return;
        loadedFor.current = "";
        setState({
          kind: "error",
          message: err instanceof Error ? err.message : "Failed to read file",
        });
      }
    })();

    return () => {
      shown.current = { key: "", read: read + 1 };
      loadedFor.current = "";
    };
  }, [
    filePath,
    sandboxId,
    isActive,
    repoId,
    readSandboxFile,
    readSandboxMediaFile,
    refreshKey,
  ]);

  return {
    state,
    revision,
    refresh: () => setRefreshKey((k) => k + 1),
    install: (content: string) => {
      if (!sandboxId || !filePath) return;
      const payload: LoadedPayload = {
        kind: "loaded",
        content,
        truncated: false,
      };
      const key = fileCacheKey(sandboxId, filePath);
      fileCache.set(key, payload);
      if (shown.current.key !== key) return;
      shown.current = { key, read: shown.current.read + 1 };
      setState(payload);
      setRevision((n) => n + 1);
    },
  };
}
