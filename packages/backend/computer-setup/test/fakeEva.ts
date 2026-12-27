import { PROGRESS_PATH, RUNNER_PATH, SETUP_PATH_PREFIX } from "../../convex/_computers/runnerPath";
import { uninstallCommand } from "../../../shared/src/computerUninstall";
import { expiredSetupScript, setupCommands, setupScript } from "../../convex/_computers/setupScript";

const PORT = Number(process.env.FAKE_EVA_PORT ?? 8787);
const [address = "127.0.0.1", mode, system, letter = "a"] = process.argv.slice(2);
const REMOVED_DURING_SETUP = "c";
const siteUrl = `http://${address}:${PORT}`;
const token = letter.repeat(64);

if (mode === "command") {
  console.log(setupCommands({ siteUrl, token })[system === "unix" ? "unix" : "windows"]);
  process.exit(0);
}

if (mode === "uninstall") {
  console.log(uninstallCommand(system === "unix" ? "Linux" : "Windows"));
  process.exit(0);
}

const built = await Bun.build({
  entrypoints: [`${import.meta.dir}/fakeRunner.ts`],
  target: "node",
});
const runner = await built.outputs[0]?.text();

const state = { progress: Array<string>(), starts: 0, removed: false };

Bun.serve({
  hostname: "0.0.0.0",
  port: PORT,
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/state") return Response.json(state);
    if (pathname === RUNNER_PATH) return new Response(runner);
    if (pathname === "/started") {
      state.starts += 1;
      return new Response();
    }
    if (pathname === "/remove") {
      state.removed = true;
      return new Response();
    }
    const given = request.headers.get("authorization")?.replace("Bearer ", "") ?? "";
    if (!/^[abc]{64}$/.test(given)) return new Response("No token", { status: 401 });
    if (pathname === PROGRESS_PATH) {
      const text = await request.text();
      console.log(`progress ${text}`);
      state.progress.push(text);
      return new Response();
    }
    const name = pathname.replace(SETUP_PATH_PREFIX, "");
    if (name === "wsl" && given.startsWith(REMOVED_DURING_SETUP)) {
      return new Response(expiredSetupScript(name));
    }
    const script = setupScript(name, {
      cloudUrl: siteUrl,
      siteUrl,
      token: given,
    });
    return new Response(script, { status: script === null ? 404 : 200 });
  },
});
console.log(`Fake Eva on ${siteUrl}`);
