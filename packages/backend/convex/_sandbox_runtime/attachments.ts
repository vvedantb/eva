import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import type { SandboxHandle } from "../_sandbox/provider";
import {
  attachmentExtensionForMimeType,
  attachmentSandboxPath,
} from "@eva/shared/attachmentLabels";
import { writeSandboxFile } from "./sandboxFiles";

export async function materializeAttachmentsToSandbox(
  ctx: ActionCtx,
  sandbox: SandboxHandle,
  turnId: string,
  storageIds: readonly Id<"_storage">[],
): Promise<string[]> {
  const paths = await Promise.all(
    storageIds.map(async (storageId, index) => {
      const blob = await ctx.storage.get(storageId);
      if (!blob) return null;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const path = attachmentSandboxPath(
        turnId,
        index,
        attachmentExtensionForMimeType(blob.type),
      );
      await writeSandboxFile(sandbox, path, bytes);
      return path;
    }),
  );
  return paths.filter((path) => path !== null);
}
