import { request } from "node:http";
import { hostname } from "node:os";
import { SITE, endLink } from "../../computer-runner/link";

const docker = (method: string, path: string) =>
  new Promise<string>((resolve, reject) => {
    request({ socketPath: "/var/run/docker.sock", method, path }, async (answer) => {
      let text = "";
      for await (const chunk of answer) text += chunk;
      if (answer.statusCode && answer.statusCode < 400) resolve(text);
      else reject(new Error(text));
    })
      .on("error", reject)
      .end();
  });

await docker("GET", "/version");
await fetch(`${SITE}/started`, { method: "POST" });
while (!(await (await fetch(`${SITE}/state`)).json()).removed) {
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
await endLink(docker, hostname());
await docker("DELETE", `/containers/${hostname()}?force=true`);
