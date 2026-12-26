import { PROGRESS_PATH, RUNNER_PATH, SETUP_PATH_PREFIX } from "../../convex/_computers/runnerPath";
import { setupCommands, setupScript } from "../../convex/_computers/setupScript";

const PORT = 8787;
const [address = "127.0.0.1", ...mode] = process.argv.slice(2);
const siteUrl = `http://${address}:${PORT}`;
const token = "a".repeat(64);

if (mode[0] === "command") {
  console.log(setupCommands({ siteUrl, token })[mode[1] === "unix" ? "unix" : "windows"]);
  process.exit(0);
}

const RUNNER = `
const { existsSync, writeFileSync } = await import("node:fs");
const { request } = await import("node:http");
const site = process.env.EVA_SITE;
const docker = await new Promise((resolve, reject) => {
  request({ socketPath: "/var/run/docker.sock", path: "/version" }, (answer) => resolve(answer.statusCode))
    .on("error", reject).end();
});
await fetch(site + "/started?docker=" + docker + "&eva=" + existsSync("/eva"), { method: "POST" });
setInterval(async () => {
  const { removed } = await (await fetch(site + "/state")).json();
  if (removed) writeFileSync("/eva/removed", "");
}, 1000);
`;

const state = { progress: Array<string>(), starts: Array<string>(), removed: false };

Bun.serve({
  hostname: "0.0.0.0",
  port: PORT,
  async fetch(request) {
    const { pathname, search } = new URL(request.url);
    if (pathname === "/state") return Response.json(state);
    if (pathname === RUNNER_PATH) return new Response(RUNNER);
    if (pathname === "/started") {
      state.starts.push(search);
      return new Response();
    }
    if (pathname === "/remove") {
      state.removed = true;
      return new Response();
    }
    if (request.headers.get("authorization") !== `Bearer ${token}`) {
      return new Response("No token", { status: 401 });
    }
    if (pathname === PROGRESS_PATH) {
      const text = await request.text();
      console.log(`progress ${text}`);
      state.progress.push(text);
      return new Response();
    }
    const script = setupScript(pathname.replace(SETUP_PATH_PREFIX, ""), {
      cloudUrl: siteUrl,
      siteUrl,
      token,
    });
    return new Response(script, { status: script === null ? 404 : 200 });
  },
});
console.log(`Fake Eva on ${siteUrl}`);
