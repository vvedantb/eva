import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { domAnimation, LazyMotion } from "motion/react";
import { ConvexProvider } from "convex/react";
import { ConvexQueryCacheProvider } from "convex-helpers/react/cache/provider";
import { validateHotkey, type Hotkey } from "@tanstack/react-hotkeys";
import { SonnerToaster, TooltipProvider } from "@vvedantb/ui";
import {
  clampPreviewCommentsDrawerWidth,
  PREVIEW_COMMENTS_DRAWER,
  ensurePreviewFontFace,
  isolatePreviewOverlays,
  PREVIEW_OVERLAY_Z,
  withPreviewFont,
} from "@eva/shared/previewOverlay";
import {
  PREVIEW_COMMENTS_CLOUD_GLOBAL,
  PREVIEW_COMMENTS_UI_ATTRIBUTE,
  PREVIEW_COMMENTS_UI_GLOBAL,
  type PreviewCommentsUiModule,
} from "@eva/shared/previewCommentsUi";
import { PortalTargetProvider } from "@/lib/portalTarget";
import { ReplyMentionInputProvider } from "@/lib/components/chat/replies/ReplyComposer";
import { renderEmbedMentionInput } from "./EmbedMentionInput";
import { setEmbedPortalTarget } from "./radixPortal";
import { createEmbedStore } from "./embedStore";
import { EmbedRoot } from "./EmbedRoot";
import { TokenConvexClient } from "./tokenConvexClient";
import css from "./embed.generated.css";

const DARK = window.matchMedia("(prefers-color-scheme: dark)");

function storedDrawerWidthPx(): number {
  const width = Number(
    window.localStorage.getItem(PREVIEW_COMMENTS_DRAWER.storageKey) ?? Number.NaN,
  );
  return Number.isFinite(width) ? width : PREVIEW_COMMENTS_DRAWER.defaultPx;
}

function subscribeScheme(onChange: () => void) {
  DARK.addEventListener("change", onChange);
  return () => DARK.removeEventListener("change", onChange);
}

function EmbedToaster() {
  const dark = useSyncExternalStore(subscribeScheme, () => DARK.matches);
  return <SonnerToaster position="bottom-right" theme={dark ? "dark" : "light"} />;
}

function isHotkey(value: string): value is Hotkey {
  return validateHotkey(value).valid;
}

const mount: PreviewCommentsUiModule["mount"] = ({ session, host }) => {
  const element = document.createElement("div");
  element.setAttribute("data-eva-annotate-overlay", "1");
  element.setAttribute(PREVIEW_COMMENTS_UI_ATTRIBUTE, "");
  element.style.cssText = `position:fixed;top:0;left:0;width:0;height:0;z-index:${PREVIEW_OVERLAY_Z.drawer};`;
  const shadow = element.attachShadow({ mode: "open" });
  for (const type of ["keydown", "keypress", "keyup"]) {
    element.addEventListener(type, (event) => {
      const origin = event.composedPath()[0];
      if (
        origin instanceof HTMLElement &&
        (origin.isContentEditable || origin.matches("input, textarea, select"))
      ) {
        event.stopPropagation();
      }
    });
  }
  const style = document.createElement("style");
  style.textContent = css;
  const root = document.createElement("div");
  root.className = "eva-root";
  const applyScheme = () => root.classList.toggle("dark", DARK.matches);
  applyScheme();
  DARK.addEventListener("change", applyScheme);
  shadow.append(style, root);
  document.documentElement.append(element);
  isolatePreviewOverlays();
  ensurePreviewFontFace();
  root.style.setProperty(
    "--font-sans",
    withPreviewFont(getComputedStyle(root).getPropertyValue("--font-sans").trim()),
  );
  setEmbedPortalTarget(root);

  const store = createEmbedStore();
  const reportDrawerWidth = () => {
    if (store.get().overlay.kind !== "drawer") return;
    host.onDrawerWidth(
      clampPreviewCommentsDrawerWidth(storedDrawerWidthPx(), window.innerWidth),
    );
  };
  window.addEventListener("resize", reportDrawerWidth);
  const cloud: unknown = Reflect.get(window, PREVIEW_COMMENTS_CLOUD_GLOBAL);
  const live =
    session && typeof cloud === "string" ? { token: session.token, cloud } : null;
  const client = new TokenConvexClient(live, host.onCommentsChanged);
  let cardKey = 0;
  createRoot(root).render(
    <ConvexProvider client={client}>
      <ConvexQueryCacheProvider expiration={0}>
        <PortalTargetProvider target={root}>
          <LazyMotion features={domAnimation}>
            <TooltipProvider>
              <ReplyMentionInputProvider input={renderEmbedMentionInput}>
                <EmbedRoot store={store} host={host} hasSession={live !== null} />
              </ReplyMentionInputProvider>
              <EmbedToaster />
            </TooltipProvider>
          </LazyMotion>
        </PortalTargetProvider>
      </ConvexQueryCacheProvider>
    </ConvexProvider>,
  );

  return {
    openCard(card) {
      cardKey += 1;
      const key = cardKey;
      store.set({ card: { key, card, rect: card.rect } });
      return {
        reposition(rect) {
          const current = store.get().card;
          if (current?.key === key) store.set({ card: { ...current, rect } });
        },
        close() {
          if (store.get().card?.key === key) store.set({ card: null });
        },
      };
    },
    openDrawer(focusId) {
      store.set({
        overlay: {
          kind: "drawer",
          focus: focusId ? { id: focusId, seq: Date.now() } : null,
        },
      });
      reportDrawerWidth();
    },
    closeDrawer() {
      if (store.get().overlay.kind === "closed") return;
      store.set({ overlay: { kind: "closed" } });
      host.onDrawerClose();
    },
    isDrawerOpen: () => store.get().overlay.kind === "drawer",
    openPopover(id, pin) {
      store.set({ overlay: { kind: "popover", popover: { id, pin } } });
    },
    setDetached(ids) {
      store.set({ detached: new Set(ids) });
    },
    setSelectShortcut(binding) {
      if (isHotkey(binding)) store.set({ selectShortcut: binding });
    },
    setLiveCursors(live) {
      if (store.get().liveCursors !== live) store.set({ liveCursors: live });
    },
  };
};

const ui: PreviewCommentsUiModule = { mount };
Reflect.set(window, PREVIEW_COMMENTS_UI_GLOBAL, ui);
