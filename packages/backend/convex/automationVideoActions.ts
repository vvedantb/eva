"use node";

import { v } from "convex/values";
import { z } from "zod";
import { internalAction, type ActionCtx } from "./_generated/server";
import {
  VIDEO_KIT_DIR,
  VIDEO_KIT_FILES,
  VIDEO_OUTPUT_PATH,
  VIDEO_POSTER_PATH,
} from "./_automationVideo/kit";
import { execHandle, getSandboxHandle } from "./_sandbox_runtime/helpers";
import type { SandboxHandle } from "./_sandbox/provider";
import { writeSandboxFile } from "./_sandbox_runtime/sandboxFiles";

const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
const UPLOAD_TIMEOUT_SECONDS = 300;

const uploadReply = z.object({ storageId: z.string().min(1) });

const sandboxArgs = { sandboxId: v.string(), repoId: v.id("githubRepos") };

export const writeVideoKit = internalAction({
  args: sandboxArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const handle = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    await execHandle(
      handle,
      `mkdir -p ${VIDEO_KIT_DIR}/src ${VIDEO_KIT_DIR}/shots ${VIDEO_KIT_DIR}/public/clips`,
      30,
    );
    await Promise.all(
      Object.entries(VIDEO_KIT_FILES).map(([path, content]) =>
        writeSandboxFile(handle, `${VIDEO_KIT_DIR}/${path}`, content),
      ),
    );
    return null;
  },
});

async function uploadFromSandbox(
  ctx: ActionCtx,
  handle: SandboxHandle,
  path: string,
  contentType: string,
): Promise<string> {
  const uploadUrl = await ctx.storage.generateUploadUrl();
  const reply = await execHandle(
    handle,
    `curl -sS --fail --max-time ${UPLOAD_TIMEOUT_SECONDS} -X POST '${uploadUrl}' -H 'Content-Type: ${contentType}' --data-binary @${path}`,
    UPLOAD_TIMEOUT_SECONDS + 10,
  );
  return uploadReply.parse(JSON.parse(reply)).storageId;
}

/** Null when the agent left no playable video. The sandbox posts the files itself, so no bytes pass through this action. */
export const uploadVideo = internalAction({
  args: sandboxArgs,
  returns: v.union(
    v.object({ storageId: v.string(), posterId: v.optional(v.string()) }),
    v.null(),
  ),
  handler: async (ctx, args): Promise<{ storageId: string; posterId?: string } | null> => {
    const handle = await getSandboxHandle(ctx, args.repoId, args.sandboxId);
    const size = Number(
      await execHandle(
        handle,
        `if ffprobe -v error ${VIDEO_OUTPUT_PATH} >/dev/null 2>&1; then wc -c < ${VIDEO_OUTPUT_PATH}; else echo 0; fi`,
        60,
      ),
    );
    if (!(size > 0)) return null;
    if (size > MAX_VIDEO_BYTES) throw new Error("The video is over 200 MB");

    const hasPoster = await execHandle(
      handle,
      `if [ -s ${VIDEO_POSTER_PATH} ]; then echo yes; fi`,
    );
    const [storageId, posterId] = await Promise.all([
      uploadFromSandbox(ctx, handle, VIDEO_OUTPUT_PATH, "video/mp4"),
      hasPoster.trim() === "yes"
        ? uploadFromSandbox(ctx, handle, VIDEO_POSTER_PATH, "image/jpeg")
        : undefined,
    ]);
    return { storageId, posterId };
  },
});
