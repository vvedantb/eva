import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import type { SandboxHandle } from "../_sandbox/provider";
import {
  attachmentExtensionForMimeType,
  attachmentSandboxPath,
} from "@eva/shared/attachmentLabels";
import { writeSandboxFile } from "./sandboxFiles";

/**
 * Downloads each attachment from Convex storage and writes it into the sandbox.
 * Returns the absolute sandbox paths written (skips ids that fail to resolve).
 */
export async function materializeAttachmentsToSandbox(
  ctx: ActionCtx,
  sandbox: SandboxHandle,
  storageIds: readonly Id<"_storage">[],
): Promise<string[]> {
  const paths = await Promise.all(
    storageIds.map(async (storageId, index) => {
      const blob = await ctx.storage.get(storageId);
      if (!blob) return null;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const path = attachmentSandboxPath(
        index,
        attachmentExtensionForMimeType(blob.type),
      );
      await writeSandboxFile(sandbox, path, bytes);
      return path;
    }),
  );
  return paths.filter((path) => path !== null);
}
