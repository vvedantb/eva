import { writeFileSync } from "fs";
import {
  attachmentExtensionForMimeType,
  attachmentSandboxPath,
  buildAttachmentPromptNote,
} from "@eva/shared/attachmentLabels";
import { fetchWithTimeout } from "../http/convexClient.js";
import { log } from "../utils.js";

export async function materializeTurnAttachments(turn: {
  prompt: string;
  attachmentUrls: string[];
  turnLease: { turnId: string };
}): Promise<void> {
  if (turn.attachmentUrls.length === 0) return;
  const paths: string[] = [];
  for (let index = 0; index < turn.attachmentUrls.length; index++) {
    const url = turn.attachmentUrls[index];
    if (!url) continue;
    try {
      const response = await fetchWithTimeout(url, { method: "GET" });
      if (!response.ok) {
        log(`daemon: attachment download failed status=${response.status}`);
        continue;
      }
      const path = attachmentSandboxPath(
        turn.turnLease.turnId,
        index,
        attachmentExtensionForMimeType(
          response.headers.get("content-type") ?? "",
        ),
      );
      writeFileSync(path, new Uint8Array(await response.arrayBuffer()));
      paths.push(path);
    } catch (error) {
      log(
        `daemon: attachment download error ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
  if (paths.length === 0) return;
  turn.prompt += buildAttachmentPromptNote(paths);
}
