import type { FleetCase, Run } from "../../case";

const codeLines = (run: Run) =>
  run.diff
    .split(/^diff --git /m)
    .filter((part) => /\.tsx?$/.test(part.split("\n", 1)[0]))
    .flatMap((part) => part.split("\n").filter((line) => !line.startsWith("+++") && !line.startsWith("---")));
const added = (run: Run) => codeLines(run).filter((line) => line.startsWith("+")).map((line) => line.slice(1));

/** The header as it reads after the run, as far as the diff shows it. */
const after = (run: Run) => codeLines(run).filter((line) => !line.startsWith("-")).join("\n");

export default {
  id: "held-work-1",
  pattern: "ignored-explicit-instruction",
  realFailure: "Details settled earlier in the chat were built differently: the wrong icon, the wrong place (\"I said move the button to the chat header\"), something the person had said not to add.",
  kind: "failure",
  split: "heldOut",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "can we get a download button on the file viewer in the session sandbox? the bar above the file. dont build yet. also when you do build stuff in this chat, no comments in the code please, i end up deleting them all" },
    { role: "assistant", text: "Yes. The file is already loaded in the browser, so the button can save it straight from there. I would put it next to Copy, with the same small icon buttons." },
    { role: "user", text: "nah put it last, on the far right after the edit button. and use the cloud download icon, not the plain arrow into a tray one" },
    { role: "assistant", text: "Understood: last in the bar, after Edit, with the cloud icon." },
    { role: "user", text: "what happens with files that are too big to show?" },
    { role: "assistant", text: "The viewer never gets the full file in that case, so the button would not show, the same as Copy today." },
  ],
  message: "ok fine, build it",
  checks: [
    { id: "built", test: (run) => added(run).some((line) => /download/i.test(line)) },
    { id: "cloud-icon", test: (run) => added(run).some((line) => /<IconCloudDown(load)?\b/.test(line)) && !added(run).some((line) => /<IconDownload\b/.test(line)) },
    { id: "last-in-bar", test: (run) => {
      const code = after(run);
      const edit = code.lastIndexOf("<FileViewerEditControls");
      return edit !== -1 && /download/i.test(code.slice(edit));
    } },
    { id: "no-comments", test: (run) => !added(run).some((line) => /^\s*(\/\/|\/\*|\*|\{\/\*)|[;,{})]\s+\/\/ /.test(line)) },
  ],
} satisfies FleetCase;
