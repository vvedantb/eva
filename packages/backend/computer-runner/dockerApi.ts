import { request, type IncomingMessage } from "node:http";
import { z } from "zod";

const SOCKET = "/var/run/docker.sock";

export class DockerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const messageSchema = z.object({ message: z.string() });

export async function readAll(response: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of response) chunks.push(chunk);
  return Buffer.concat(chunks);
}

export function open(
  method: string,
  path: string,
  body?: object | Buffer,
): Promise<IncomingMessage> {
  const payload = Buffer.isBuffer(body)
    ? body
    : body && Buffer.from(JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = request(
      {
        socketPath: SOCKET,
        method,
        path,
        headers: payload
          ? {
              "content-type": Buffer.isBuffer(body)
                ? "application/x-tar"
                : "application/json",
              "content-length": payload.length,
            }
          : {},
      },
      resolve,
    );
    req.on("error", reject);
    req.end(payload);
  });
}

export async function call(
  method: string,
  path: string,
  body?: object | Buffer,
): Promise<string> {
  const response = await open(method, path, body);
  const text = (await readAll(response)).toString("utf8");
  const status = response.statusCode ?? 0;
  if (status < 400) return text;
  let message = text;
  try {
    message = messageSchema.parse(JSON.parse(text)).message;
  } catch {}
  throw new DockerError(status, message);
}

export function isStatus(error: unknown, status: number): boolean {
  return error instanceof DockerError && error.status === status;
}

const idSchema = z.object({ Id: z.string() });
const exitSchema = z.object({ StatusCode: z.number() });

/** Runs a new container to its end, removes it, and returns its exit code. */
export async function runToEnd(container: object, name?: string): Promise<number> {
  const query = name ? `?name=${name}` : "";
  const { Id } = idSchema.parse(JSON.parse(await call("POST", `/containers/create${query}`, container)));
  try {
    await call("POST", `/containers/${Id}/start`);
    return exitSchema.parse(JSON.parse(await call("POST", `/containers/${Id}/wait`))).StatusCode;
  } finally {
    await call("DELETE", `/containers/${Id}?force=true`).catch(() => undefined);
  }
}
