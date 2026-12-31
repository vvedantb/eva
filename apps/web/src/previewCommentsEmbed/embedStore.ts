import type { Hotkey } from "@tanstack/react-hotkeys";
import { PREVIEW_SELECT_ELEMENT_DEFAULT_HOTKEY } from "@eva/shared/previewFrameMessages";
import type {
  PreviewCommentsUiCard,
  PreviewViewportRect,
} from "@eva/shared/previewCommentsUi";
import type {
  PinFocus,
  PinPopover,
} from "@/lib/components/previewComments/pinTargets";

type EmbedOverlay =
  | { kind: "closed" }
  | { kind: "drawer"; focus: PinFocus | null }
  | { kind: "popover"; popover: PinPopover };

export interface EmbedCard {
  key: number;
  card: PreviewCommentsUiCard;
  rect: PreviewViewportRect;
}

export interface EmbedState {
  overlay: EmbedOverlay;
  card: EmbedCard | null;
  detached: ReadonlySet<string>;
  selectShortcut: Hotkey;
  liveCursors: boolean;
}

export function createEmbedStore() {
  let state: EmbedState = {
    overlay: { kind: "closed" },
    card: null,
    detached: new Set(),
    selectShortcut: PREVIEW_SELECT_ELEMENT_DEFAULT_HOTKEY,
    liveCursors: false,
  };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(next: Partial<EmbedState>) {
      state = { ...state, ...next };
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type EmbedStore = ReturnType<typeof createEmbedStore>;
