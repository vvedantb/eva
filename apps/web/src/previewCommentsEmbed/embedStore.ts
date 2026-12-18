import type {
  PreviewCommentsUiCard,
  PreviewViewportRect,
} from "@eva/shared/previewCommentsUi";
import type {
  PinFocus,
  PinPopover,
} from "@/lib/components/previewComments/pinTargets";

export type EmbedOverlay =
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
}

export function createEmbedStore() {
  let state: EmbedState = {
    overlay: { kind: "closed" },
    card: null,
    detached: new Set(),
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
