"use node";

import { v } from "convex/values";
import { z } from "zod";
import { internalAction } from "./_generated/server";
import {
  VIDEO_KIT_DIR,
  VIDEO_KIT_FILES,
  VIDEO_OUTPUT_PATH,
} from "./_automationVideo/kit";
import { execHandle, getSandboxHandle } from "./_sandbox_runtime/helpers";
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

/** Null when the agent left no playable video. The sandbox posts the file itself, so its bytes never pass through this action. */
export const uploadVideo = internalAction({
  args: sandboxArgs,
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args): Promise<string | null> => {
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

    const uploadUrl = await ctx.storage.generateUploadUrl();
    const reply = await execHandle(
      handle,
      `curl -sS --fail --max-time ${UPLOAD_TIMEOUT_SECONDS} -X POST '${uploadUrl}' -H 'Content-Type: video/mp4' --data-binary @${VIDEO_OUTPUT_PATH}`,
      UPLOAD_TIMEOUT_SECONDS + 10,
    );
    return uploadReply.parse(JSON.parse(reply)).storageId;
  },
});
