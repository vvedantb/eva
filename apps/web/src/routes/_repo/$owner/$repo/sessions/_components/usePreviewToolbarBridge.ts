import { useEffect } from "react";
import {
  formatForDisplay,
  parseHotkey,
  useHotkey,
} from "@tanstack/react-hotkeys";
import {
  PREVIEW_FRAME_MESSAGE,
  type PreviewHotkey,
} from "@eva/shared/previewFrameMessages";
import {
  PREVIEW_SELECT_EVENTS,
  nextPreviewSelectMode,
  previewCommentModeNotice,
  type PreviewSelectEvent,
  type PreviewSelectMode,
} from "@eva/shared/previewComments";
import { useShortcut, useShortcutBinding } from "@/lib/hotkeys/useShortcut";
import { isFromFrame, postToFrame } from "@/lib/utils/frameMessaging";
import { readPreviewToolbarTheme } from "../_utils/previewToolbarTheme";

export interface PreviewToolbarState {
  selectEnabled: boolean;
  commentsEnabled: boolean;
  commentsActive: boolean;
  commentCount: number;
  sketchEnabled: boolean;
  sketchActive: boolean;
}

export interface PreviewToolbarActions {
  select: (event: PreviewSelectEvent) => void;
  comments: () => void;
  sketch: () => void;
  screenshot: () => void;
}

function isToolbarAction(
  value: unknown,
): value is Exclude<keyof PreviewToolbarActions, "select"> {
  return (
    value === "comments" ||
    value === "sketch" ||
    value === "screenshot"
  );
}

/**
 * Connects Eva to the toolbar the proxy injects into the previewed page. The
 * page draws the buttons and reports clicks; Eva owns what select, comments,
 * sketch and screenshot do, and tells the page which of them to show and
 * whether they are on. Freeze lives wholly in the page.
 *
 * The Select element shortcut works on both sides: here while focus is in
 * Eva, and in the page (which gets the binding with the state) while focus is
 * in the preview. Esc leaves select mode from Eva; the page handles its own.
 */
export function usePreviewToolbarBridge({
  iframeElement,
  shown,
  state,
  actions,
}: {
  iframeElement: HTMLIFrameElement | null;
  shown: boolean;
  state: PreviewToolbarState & { selectMode: PreviewSelectMode };
  actions: PreviewToolbarActions;
}) {
  const {
    selectEnabled,
    commentsEnabled,
    commentsActive,
    commentCount,
    sketchEnabled,
    sketchActive,
  } = state;
  const selectBinding = useShortcutBinding("previewSelectElement");

  function select(event: PreviewSelectEvent) {
    if (event === "shortcut") {
      postToFrame(iframeElement, {
        type: PREVIEW_FRAME_MESSAGE.toolbarNotice,
        notice: previewCommentModeNotice(
          nextPreviewSelectMode(state.selectMode, event),
          formatForDisplay(selectBinding),
        ),
      });
    }
    actions.select(event);
  }

  useShortcut("previewSelectElement", () => select("shortcut"), {
    enabled: shown && selectEnabled,
  });
  useHotkey("Escape", () => select("exit"), {
    enabled: shown && state.selectMode !== "off",
    ignoreInputs: true,
  });

  useEffect(() => {
    function sendState() {
      const selectHotkey = parseHotkey(selectBinding);
      postToFrame(iframeElement, {
        type: PREVIEW_FRAME_MESSAGE.toolbarState,
        selectEnabled,
        commentsEnabled,
        commentsActive,
        commentCount,
        sketchEnabled,
        sketchActive,
        selectHotkey: {
          key: selectHotkey.key,
          ctrl: selectHotkey.ctrl,
          shift: selectHotkey.shift,
          alt: selectHotkey.alt,
          meta: selectHotkey.meta,
        } satisfies PreviewHotkey,
        selectHotkeyLabel: formatForDisplay(selectBinding),
        theme: readPreviewToolbarTheme(),
      });
    }
    sendState();
    const themeObserver = new MutationObserver(sendState);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    function onMessage(event: MessageEvent) {
      if (!isFromFrame(event, iframeElement)) return;
      if (typeof event.data !== "object" || event.data === null) return;
      const type = Reflect.get(event.data, "type");
      if (type === PREVIEW_FRAME_MESSAGE.annotateReady) {
        sendState();
        return;
      }
      if (type !== PREVIEW_FRAME_MESSAGE.toolbarAction) return;
      const action = Reflect.get(event.data, "action");
      if (action === "select") {
        const selectEvent = Reflect.get(event.data, "event");
        select(
          PREVIEW_SELECT_EVENTS.find((known) => known === selectEvent) ??
            "button",
        );
        return;
      }
      if (isToolbarAction(action)) actions[action]();
    }
    window.addEventListener("message", onMessage);
    return () => {
      themeObserver.disconnect();
      window.removeEventListener("message", onMessage);
    };
  }, [
    iframeElement,
    actions,
    selectEnabled,
    commentsEnabled,
    commentsActive,
    commentCount,
    sketchEnabled,
    sketchActive,
    selectBinding,
  ]);
}
