import { PROGRESS_PATH, RUNNER_PATH, SETUP_PATH_PREFIX } from "../../convex/_computers/runnerPath";
import { setupCommands, setupScript } from "../../convex/_computers/setupScript";

const PORT = 8787;
const [address = "127.0.0.1", mode, system, letter = "a"] = process.argv.slice(2);
const siteUrl = `http://${address}:${PORT}`;
const token = letter.repeat(64);

if (mode === "command") {
  console.log(setupCommands({ siteUrl, token })[system === "unix" ? "unix" : "windows"]);
  process.exit(0);
}

const RUNNER = `
const { existsSync, writeFileSync } = await import("node:fs");
const { request } = await import("node:http");
const { hostname } = await import("node:os");
const site = process.env.EVA_SITE;
const docker = (method, path) => new Promise((resolve, reject) => {
  request({ socketPath: "/var/run/docker.sock", method, path }, (answer) => resolve(answer.statusCode))
    .on("error", reject).end();
});
const query = "?docker=" + (await docker("GET", "/version")) + "&eva=" + existsSync("/eva");
await fetch(site + "/started" + query, { method: "POST" });
while (!(await (await fetch(site + "/state")).json()).removed) {
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
writeFileSync("/eva/removed", "");
await docker("DELETE", "/containers/" + hostname() + "?force=true");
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
    const given = request.headers.get("authorization")?.replace("Bearer ", "") ?? "";
    if (!/^[ab]{64}$/.test(given)) return new Response("No token", { status: 401 });
    if (pathname === PROGRESS_PATH) {
      const text = await request.text();
      console.log(`progress ${text}`);
      state.progress.push(text);
      return new Response();
    }
    const script = setupScript(pathname.replace(SETUP_PATH_PREFIX, ""), {
      cloudUrl: siteUrl,
      siteUrl,
      token: given,
    });
    return new Response(script, { status: script === null ? 404 : 200 });
  },
});
console.log(`Fake Eva on ${siteUrl}`);
