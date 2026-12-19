import { api } from "@eva/backend";
import {
  DRAFT_SAVE_DELAY_MS,
  decideDraftPull,
  rememberOwnSave,
} from "@eva/shared";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { useState } from "react";

type DraftTarget = FunctionArgs<
  typeof api.drafts.getForTarget
>["target"];
type SaveDraft = (args: {
  target: DraftTarget;
  content: string;
}) => Promise<null>;

function targetKey(target: DraftTarget): string {
  return `sessionChat:${target.chatId}`;
}

type DraftSync = {
  ownSaves: string[];
  lastSaved: string | null;
  inFlight: boolean;
  next: string | null;
  timer: ReturnType<typeof setTimeout> | null;
};
const syncs = new Map<string, DraftSync>();

function syncFor(key: string): DraftSync {
  const existing = syncs.get(key);
  if (existing) return existing;
  const created: DraftSync = {
    ownSaves: [],
    lastSaved: null,
    inFlight: false,
    next: null,
    timer: null,
  };
  syncs.set(key, created);
  return created;
}

async function flush(sync: DraftSync, save: SaveDraft, target: DraftTarget) {
  sync.inFlight = true;
  while (sync.next !== null) {
    const content = sync.next;
    sync.next = null;
    try {
      // eslint-disable-next-line no-await-in-loop
      await save({ target, content });
    } catch {
    }
  }
  sync.inFlight = false;
}

export function useDraftSync(target: DraftTarget | null) {
  const remote = useQuery(
    api.drafts.getForTarget,
    target ? { target } : "skip",
  );
  const setDraft = useMutation(api.drafts.set);
  const [considered, setConsidered] = useState<string | null | undefined>(
    undefined,
  );

  const save = (tokenized: string) => {
    if (!target || remote === undefined) return;
    const sync = syncFor(targetKey(target));
    if (tokenized === sync.lastSaved) return;
    sync.lastSaved = tokenized;
    sync.ownSaves = rememberOwnSave(sync.ownSaves, tokenized);
    sync.next = tokenized;
    if (sync.timer !== null) clearTimeout(sync.timer);
    sync.timer = setTimeout(() => {
      sync.timer = null;
      if (!sync.inFlight) void flush(sync, setDraft, target);
    }, DRAFT_SAVE_DELAY_MS);
  };

  const pull = (composer: {
    text: string;
    load: (tokenized: string) => void;
  }) => {
    if (!target || remote === considered) return;
    setConsidered(remote);
    const sync = syncFor(targetKey(target));
    const decision = decideDraftPull({
      remoteContent: remote,
      editorValue: composer.text,
      ownSaves: sync.ownSaves,
    });
    if (!decision.apply || typeof remote !== "string") return;
    sync.lastSaved = remote;
    sync.ownSaves = rememberOwnSave(sync.ownSaves, remote);
    composer.load(remote);
  };

  return { save, pull };
}
