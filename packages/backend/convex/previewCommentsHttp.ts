import type { HttpRouter } from "convex/server";
import { extractBearerToken } from "@vvedantb/server";
import {
  PREVIEW_COMMENTS_CLOUD_GLOBAL,
  PREVIEW_COMMENTS_UI_ROUTE,
} from "@eva/shared/previewCommentsUi";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { PREVIEW_COMMENTS_UI_SCRIPT } from "./_sandbox_runtime/previewCommentsUi.generated";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-max-age": "600",
};

const OPS = ["list", "send", "upload", "resolve", "viewers"] as const;

export function registerPreviewCommentRoutes(http: HttpRouter): void {
  http.route({
    path: PREVIEW_COMMENTS_UI_ROUTE,
    method: "GET",
    handler: httpAction(async () => {
      const cloud = process.env.CONVEX_CLOUD_URL;
      const script = cloud
        ? `globalThis[${JSON.stringify(PREVIEW_COMMENTS_CLOUD_GLOBAL)}]=${JSON.stringify(cloud)};\n${PREVIEW_COMMENTS_UI_SCRIPT}`
        : PREVIEW_COMMENTS_UI_SCRIPT;
      return new Response(script, {
        headers: {
          "content-type": "application/javascript; charset=utf-8",
          "cache-control": "no-cache",
        },
      });
    }),
  });
  for (const op of OPS) {
    const path = `/preview-comments/${op}`;
    http.route({
      path,
      method: "OPTIONS",
      handler: httpAction(async () => new Response(null, { headers: CORS })),
    });
    http.route({
      path,
      method: "POST",
      handler: httpAction(async (ctx, request) => {
        const token = extractBearerToken(request.headers.get("authorization"));
        if (!token) {
          return new Response(JSON.stringify({ error: "Missing token" }), {
            status: 401,
            headers: { ...CORS, "content-type": "application/json" },
          });
        }
        const result = await ctx.runAction(internal.previewCommentsNode.handle, {
          op,
          token,
          body: await request.text(),
        });
        return new Response(result.json, {
          status: result.status,
          headers: { ...CORS, "content-type": "application/json" },
        });
      }),
    });
  }
}
