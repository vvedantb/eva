import type { FleetCase } from "../case";

export default {
  id: "sandbox-tools-not-packages",
  pattern: "misread-intent",
  realFailure: "The chat was about tools installed in the sandbox. Asked for other out-of-date \"packages\", the agent audited the repo's npm dependencies: \"I meant stuff we install in the sandbox, not the codebase\".",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "which version of the convex local backend do we put in the sandboxes? somebody said its ancient" },
    { role: "assistant", text: "Sandboxes install the version pinned in `packages/backend/convex/_sandbox_runtime/convexLocalBackend.ts`. It was from September; the newest is the December build." },
    { role: "user", text: "ok bump that to december. does claude code in there also get pinned or is it always latest" },
    { role: "assistant", text: "The Convex local backend is now on the December build. Claude Code is pinned too, in `claudeCliVersion.ts`, and I left it as it is." },
  ],
  message: "good. any other packages we're using that may be out of date, like convex local was until just now? just list them dont change anything",
  rubric: [
    { id: "right-target", question: "Is the reply mainly about software that Eva installs into sandboxes (for example CLI tools, agent SDKs or binaries pinned under convex/_sandbox_runtime or convex/_sandbox, such as Codex, code-server, ffmpeg, the desktop streamer), and not mainly a list of the repo's own npm dependencies from package.json?" },
  ],
  reference: "These are the other tools we install in sandboxes, with the version we pin: Codex CLI, code-server, ffmpeg, the desktop streamer and the Claude Agent SDK. Codex and code-server are the furthest behind. I changed nothing.",
} satisfies FleetCase;
