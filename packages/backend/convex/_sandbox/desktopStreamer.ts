import { v } from "convex/values";
import { z } from "zod";

const desktopStreamerSchema = z.enum(["novnc", "voxl"]);

/**
 * Which server streams the sandbox desktop to the Computer tab: websockify +
 * noVNC (default), or voxl (H.264 over WebSocket). The `DESKTOP_STREAMER`
 * Convex env var picks it per deployment, so it doubles as a kill switch with
 * no schema change.
 */
export type DesktopStreamer = z.infer<typeof desktopStreamerSchema>;

export const desktopStreamerValidator = v.union(
  v.literal("novnc"),
  v.literal("voxl"),
);

/** The streamer `DESKTOP_STREAMER` asks for; unset or unknown → noVNC. */
export function configuredDesktopStreamer(): DesktopStreamer {
  const parsed = desktopStreamerSchema.safeParse(process.env.DESKTOP_STREAMER);
  return parsed.success ? parsed.data : "novnc";
}
