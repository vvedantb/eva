import { previewWakePath, type PreviewWakeKind } from "@eva/shared";
import * as WebBrowser from "expo-web-browser";
import { WEB_URL } from "@/config";

/**
 * Opens a chat's preview in the browser at `path` (the wake page wakes a
 * sleeping sandbox first). Undefined for a chat with no sandbox owner.
 */
export function chatPreviewOpener(chat: {
  session?: { id: string };
  task?: { id: string };
  project?: { id: string };
}): ((path: string | undefined) => void) | undefined {
  const owner: { kind: PreviewWakeKind; id: string } | null = chat.session
    ? { kind: "session", id: chat.session.id }
    : chat.task
      ? { kind: "task", id: chat.task.id }
      : chat.project
        ? { kind: "project", id: chat.project.id }
        : null;
  if (!owner) return undefined;
  return (path) => void WebBrowser.openBrowserAsync(`${WEB_URL}${previewWakePath({ ...owner, path })}`);
}
