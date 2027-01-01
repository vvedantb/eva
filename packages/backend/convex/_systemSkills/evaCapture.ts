import { RECORDING_HELPER_PATH } from "@eva/shared/recordingChapters";
import type { SystemSkillHydration } from "./registry";

export function buildEvaCaptureContent(
  hydration: SystemSkillHydration,
): string {
  const devPort = hydration.devPort ?? 3000;
  const appUrl = `http://localhost:${devPort}`;
  const rootDirectoryLine = hydration.rootDirectory
    ? `\n- App directory: \`/tmp/repo/${hydration.rootDirectory}\` — run app commands there, but always write captures to the repo-root folders below.`
    : "";
  const startupLine =
    hydration.startupCommands && hydration.startupCommands.length > 0
      ? `\n- Background services Eva starts for this repo: ${hydration.startupCommands.map((command) => `\`${command}\``).join(", ")}. They must be healthy before you capture.`
      : "";

  return `# eva-capture

Capture visual proof of what changed and leave the files on disk. Eva uploads whatever is left in the deliverable folders when the turn ends and posts it into the chat.

## This repo
- Repo: ${hydration.owner}/${hydration.name}
- App URL: ${appUrl}${rootDirectoryLine}${startupLine}

## Step 1 — Decide what to capture
1. \`cd /tmp/repo && git status --short && git diff HEAD\` for this turn's uncommitted work.
2. \`git log --oneline -5\`, then \`git show HEAD\` for work committed in earlier turns.
3. Write a short plan before capturing: which files changed, which user-visible UI each one affects, which route(s) on ${appUrl} to open, and what must be in frame for a reviewer to confirm the change.
4. Do not capture a random page. The capture must match the diff or the user's explicit request.

## Step 2 — Get the app up
Call eva MCP \`start_dev_server\` (it does nothing if the server on port ${devPort} already runs). A cold compile takes 1-2 minutes, so retry \`curl -sf ${appUrl}\` for about 2 minutes. If the port still serves nothing, read \`get_dev_server_logs\` and report it. Never start a dev server yourself: duplicates have caused out-of-memory crashes on this VM.

Check the page for backend errors before capturing. If you see Convex errors ("Could not find public function", "Server Error", missing query or mutation, connection refused), check \`/tmp/bg-*.log\`, call eva MCP \`restart_background_commands\`, wait for the deploy, then reload.

## Step 3 — Use the shared browser
So the user can watch live:
1. Call the eva MCP \`browser_start\` tool (shared desktop Chrome with CDP on 9222).
2. Run \`agent-browser connect 9222\` once. All later agent-browser commands drive that Chrome.
3. Call \`browser_lock\` before interacting and \`browser_unlock\` when done.
4. Skip \`set viewport\` in this mode — Chrome is already 1920x1080.

If \`browser_start\` fails or is unavailable, fall back to headless agent-browser and run \`agent-browser set viewport 1920 1080\`.

## Step 4 — Capture
- Deliverables go to \`/tmp/repo/recordings/\` (video) and \`/tmp/repo/screenshots/\` (stills). Chat captions each capture with its file name, so name it for what it shows (e.g. \`empty-box-page.png\`, not \`shot1.png\`). Always use absolute paths — relative paths resolve against the agent-browser daemon's cwd, not your shell's.
- Clear leftovers first, but keep the \`.posted/\` archive (captures already posted to chat, kept for reuse): \`mkdir -p /tmp/repo/recordings /tmp/repo/screenshots && find /tmp/repo/recordings /tmp/repo/screenshots -maxdepth 1 -type f -delete\`. Never \`rm -rf\` these folders.
- Open the route from your plan and wait at least 5 seconds after each navigation for the page to render.
- Default to video, recorded with Eva's helper. Each chapter becomes a step the user can click in the chat player:
  - \`${RECORDING_HELPER_PATH} start /tmp/repo/recordings/<name>.webm\` records the current page with a visible pointer.
  - \`${RECORDING_HELPER_PATH} step "Open the delete menu"\` names the step you are about to do. Run it just before the action.
  - \`${RECORDING_HELPER_PATH} check "The deletion warning shows" --text "Delete this item?"\` looks at the page and marks the chapter passed or failed. The arguments are those of \`agent-browser wait\`: \`--text\`, \`--url\`, \`--fn\` or a selector. It gives up after 5 seconds.
  - \`${RECORDING_HELPER_PATH} stop\` saves the video and its chapters.
- Hold each result on screen for about a second (\`agent-browser wait 1000\`), so the viewer can see it.
- Write chapter titles for the user: what they see, in under 8 words, never "Click". Use 3 to 8 chapters, and a check for each result that proves the change.
- When a check fails, find out why. Fix the change or the check and record again. If the failure is real and you cannot fix it, leave the recording as it is and say so in your reply.
- A few seconds after the start, run \`ls -la /tmp/repo/recordings/\` and confirm the .webm exists and is growing — ffmpeg writes it progressively, so a missing or 0-byte file means recording is broken (usually no ffmpeg). Do not retry-loop; fall back to screenshots and tell the user.
- A screenshot is enough for a small copy or style change: \`agent-browser screenshot /tmp/repo/screenshots/<name>.png\`. Even a one-character text change must be captured on the live page.
- Working captures — page-state checks, login verification, "did it render" shots — go to \`/tmp/checks/\`, never the deliverable folders. When the turn ends those two folders must hold exactly what the user asked for and nothing else.
- For "each" or "all features" requests, first write a checklist naming every feature, then produce one isolated deliverable per item unless the user asks for a combined walkthrough. Do not finish until every checklist item has a non-empty file in the deliverable folder.

## Step 5 — Verify, then report
Re-read your plan and confirm the capture shows the same UI the diff changed. Re-capture once if you see a runtime error, a blank page, an error boundary, a loading spinner, or the old state.

Then reply naming which file demonstrates what. "Recording now" is not a final answer — finish the captures first. If capture is impossible, report the concrete failure rather than promising future work.

## Rules
- Capturing does not edit source files, commit, or push. Do those only as part of the user's task, not for the capture.
- Do not use \`create_artifact\` (or any /artifacts/… link) or paste a URL for these captures. Eva uploads the files left on disk and renders them in chat with the video player.
- After posting, Eva moves each file into \`.posted/\` inside the same folder (e.g. \`/tmp/repo/screenshots/.posted/\`). Reuse those copies in later turns instead of recapturing. Never delete \`.posted/\`. Copying a file from it back into the deliverable folder posts it to chat again; copy a video together with its \`.chapters.jsonl\` file.
- To embed a capture in a PR comment or Linear issue (GitHub and Linear cannot see chat attachments): eva MCP \`upload_media\`, curl the file to the returned uploadUrl, then \`get_media_url\` for a permanent public link. Upload the \`.posted/\` copy of an earlier capture instead of recapturing.
- Do not commit the recordings or screenshots folders.
- Leave the app and background services running.
- Never use \`pkill -f\`, \`pgrep -f\`, \`killall\`, or another broad command-line match to clean up ffmpeg, Chrome, or recording processes — the recording instructions are in this turn's command line, so a broad match can kill the turn. Stop recordings with \`${RECORDING_HELPER_PATH} stop\`; otherwise capture an exact PID at launch and stop only that PID.
- Never use \`sleep\` or \`2>/dev/null\` without \`|| echo "fallback"\`.
`;
}
