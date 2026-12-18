import { previewWakeUrl, type PreviewWakeParams } from "@eva/shared";
import * as WebBrowser from "expo-web-browser";
import { WEB_URL } from "@/config";

export function previewWakeLink(params: PreviewWakeParams): string {
  return previewWakeUrl(WEB_URL, params);
}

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
