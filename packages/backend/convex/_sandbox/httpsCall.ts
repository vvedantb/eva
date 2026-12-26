"use node";

import { request } from "https";

/**
 * One HTTPS call. A command can stay quiet for minutes, and `fetch` gives up on
 * a quiet reply after 300 s.
 */
export function httpsCall(
  method: string,
  url: string,
  headers: Record<string, string>,
  body: string | undefined,
  timeoutMs: number,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      { method, headers, signal: AbortSignal.timeout(timeoutMs) },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    req.on("socket", (socket) => socket.setKeepAlive(true, 15_000));
    req.on("error", reject);
    req.end(body);
  });
}

export function parseJson(body: string) {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}
