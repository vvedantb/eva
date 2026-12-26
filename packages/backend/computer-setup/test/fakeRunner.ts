import { request } from "node:http";
import { hostname } from "node:os";
import { SITE, endLink, registerLink } from "../../computer-runner/link";

const docker = (method: string, path: string) =>
  new Promise<number | undefined>((resolve, reject) => {
    request({ socketPath: "/var/run/docker.sock", method, path }, (answer) => {
      answer.resume();
      resolve(answer.statusCode);
    })
      .on("error", reject)
      .end();
  });

registerLink();
await fetch(`${SITE}/started?docker=${await docker("GET", "/version")}`, { method: "POST" });
while (!(await (await fetch(`${SITE}/state`)).json()).removed) {
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
endLink();
await docker("DELETE", `/containers/${hostname()}?force=true`);
