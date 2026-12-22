import { v } from "convex/values";
import { z } from "zod";

const desktopStreamerSchema = z.enum(["novnc", "voxl"]);

export type DesktopStreamer = z.infer<typeof desktopStreamerSchema>;

export const desktopStreamerValidator = v.union(
  v.literal("novnc"),
  v.literal("voxl"),
);

export function configuredDesktopStreamer(): DesktopStreamer {
  const parsed = desktopStreamerSchema.safeParse(process.env.DESKTOP_STREAMER);
  return parsed.success ? parsed.data : "novnc";
}
