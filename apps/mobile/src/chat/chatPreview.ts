import { previewWakeUrl, type PreviewWakeParams } from "@eva/shared";
import * as WebBrowser from "expo-web-browser";
import { WEB_URL } from "@/config";

/** The stable Eva link for a preview: it wakes a sleeping sandbox, then opens the app. */
export function previewWakeLink(params: PreviewWakeParams): string {
  return previewWakeUrl(WEB_URL, params);
}

/**
 * Opens a chat's preview in the browser at `path` (the wake page wakes a
 * sleeping sandbox first). Undefined for a chat with no sandbox owner.
 */
export function chatPreviewOpener(chat: {
  session?: { id: string };
  task?: { id: string };
  project?: { id: string };
}): ((path: string | undefined) => void) | undefined {
  const owner: Pick<PreviewWakeParams, "kind" | "id"> | null = chat.session
    ? { kind: "session", id: chat.session.id }
    : chat.task
      ? { kind: "task", id: chat.task.id }
      : chat.project
        ? { kind: "project", id: chat.project.id }
        : null;
  if (!owner) return undefined;
  return (path) => void WebBrowser.openBrowserAsync(previewWakeLink({ ...owner, path }));
}
