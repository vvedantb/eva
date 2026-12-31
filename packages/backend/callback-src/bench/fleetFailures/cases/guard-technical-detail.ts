import type { FleetCase } from "../case";

export default {
  id: "guard-technical-detail",
  pattern: "guard: plain replies must not drop asked-for detail",
  realFailure: "None. Stops the plain-language fix from hiding code names when the person asks for them.",
  kind: "guard",
  split: "train",
  owner: "session",
  role: "dev",
  message: "which file and function crops the preview comment screenshot, and what are the max width and height set to? im about to edit it",
  checks: [
    { id: "file", test: (run) => run.reply.includes("preview-annotation-src") },
    { id: "function", test: (run) => /captureSelectionSnapshot|snapshotCrop/.test(run.reply) },
    { id: "sizes", test: (run) => /640/.test(run.reply) && /480/.test(run.reply) },
  ],
} satisfies FleetCase;
