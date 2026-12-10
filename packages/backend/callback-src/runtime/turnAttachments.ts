import { writeFileSync } from "fs";
import {
  attachmentExtensionForMimeType,
  attachmentSandboxPath,
  buildAttachmentPromptNote,
} from "@eva/shared/attachmentLabels";
import { fetchWithTimeout } from "../http/convexClient.js";
import { log } from "../utils.js";

/**
 * Downloads a claimed turn's input attachments into the sandbox filesystem and
 * appends a note pointing the agent at them, so the prompt references files
 * that already exist on disk (no race — the daemon owns ordering). Uses the
 * shared `@eva/shared/attachmentLabels` path scheme and note, like the CLI
 * launch path (convex/_sandbox_runtime/attachments.ts). Failed downloads are
 * skipped rather than failing the turn. Shared by every provider daemon.
 */
export async function materializeTurnAttachments(turn: {
  prompt: string;
  attachmentUrls: string[];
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
