import { useEffect, useSyncExternalStore } from "react";
import { useAction } from "convex/react";
import { api, type Id } from "@eva/backend";
import {
  loadSandboxFileList,
  releaseSandboxFileList,
  sandboxFileListState,
  subscribeSandboxFileLists,
  type SandboxFileListState,
} from "./sandboxFileListStore";

export interface SandboxFileListApi {
  state: SandboxFileListState;
  refresh: () => void;
  preload: () => void;
}

/** Loads the list while a surface that shows it is open. */
export function useLoadFileListWhileOpen(
  { state, refresh }: SandboxFileListApi,
  isOpen: boolean,
): void {
  const needsLoad = isOpen && state.kind === "idle";
  /* eslint-disable no-effect/no-event-handler */
  useEffect(() => {
    if (needsLoad) refresh();
  }, [needsLoad, refresh]);
  /* eslint-enable no-effect/no-event-handler */
}

export function useSandboxFileList({
  sandboxId,
  repoId,
  isActive,
  isOpen,
  rootPath,
}: {
  sandboxId: string | undefined;
  repoId: Id<"githubRepos">;
  isActive: boolean;
  isOpen: boolean;
  rootPath?: string;
}): SandboxFileListApi {
  const listSandboxFiles = useAction(api.sandbox.listSandboxFiles);
  const key = sandboxId ? `${sandboxId}:${rootPath ?? ""}` : "";
  const stored = useSyncExternalStore(subscribeSandboxFileLists, () =>
    sandboxFileListState(key),
  );

  useEffect(() => {
    if (!isActive) return;
    return () => releaseSandboxFileList(key);
  }, [isActive, key]);

  const refresh = () => {
    if (!sandboxId || !isActive) return;
    void loadSandboxFileList(key, () =>
      listSandboxFiles({ sandboxId, repoId, rootPath }),
    );
  };
  const preload = () => {
    if (isOpen) return;
    if (stored.kind === "idle" || stored.kind === "error") refresh();
  };

  const state: SandboxFileListState =
    sandboxId && !isActive ? { kind: "not_running" } : stored;
  const fileList = { state, refresh, preload };
  useLoadFileListWhileOpen(fileList, isOpen);
  return fileList;
}
