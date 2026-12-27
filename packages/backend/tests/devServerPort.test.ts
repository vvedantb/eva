import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, spyOn, test } from "bun:test";
import { launchDevServerInConsole } from "../convex/_pty/launchDevServerInConsole";
import { localGitSandboxHandle } from "./_helpers/localGitSandbox";

test("a dev command that reads the port from ${PORT} leaves the preview guard's port free", async () => {
  spyOn(console, "log").mockImplementation(() => {});
  const dir = mkdtempSync(join(tmpdir(), "dev-port-"));
  let script = "";
  const sandbox = {
    ...localGitSandboxHandle({ workspace: dir }),
    exec: async () => ({ exitCode: 0, output: "free" }),
    writeFile: async (_path: string, content: string | Uint8Array) => {
      script = String(content);
    },
  };
  const devCommand = "HOSTNAME=0.0.0.0 PORT=47813 DEBUG=1 echo listens on ${PORT:-3000}";
  await launchDevServerInConsole(sandbox, "owner", devCommand, 47813, dir);
  const env = { PATH: process.env.PATH };
  const output = execFileSync("bash", ["-c", script], { cwd: dir, encoding: "utf8", env });
  expect(output.trim().split("\n").at(-1)).toBe("listens on 47813");
});
