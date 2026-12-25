import { expect, test } from "bun:test";
import { maskToolSecrets } from "../runtime/maskToolSecrets.js";

function run(stdout: string) {
  return maskToolSecrets(
    {
      hook_event_name: "PostToolUse",
      session_id: "s",
      transcript_path: "",
      cwd: "/",
      tool_name: "Bash",
      tool_input: {},
      tool_use_id: "t",
      tool_response: { stdout, stderr: "", interrupted: false },
    },
    "t",
    { signal: new AbortController().signal },
  );
}

test("the model gets the command output with the secret masked and its shape kept", async () => {
  expect(await run("TOKEN=ghp_abcdefghijklmnop done")).toEqual({
    hookSpecificOutput: {
      hookEventName: "PostToolUse",
      updatedToolOutput: { stdout: "TOKEN=*** done", stderr: "", interrupted: false },
    },
  });
});

test("output with no secret is not rewritten", async () => {
  expect(await run("On branch main")).toEqual({});
});
