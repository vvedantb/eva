"use node";

import { z } from "zod";

const API = "https://api.cloudflare.com/client/v4";
const TIMEOUT_MS = 15_000;
const HOST_EXISTS = [81053, 81057, 81058];

/** `domain` is a whole zone, because its free certificate covers one level below it. */
export interface CloudflareAccess {
  apiToken: string;
  domain: string;
}

export interface CloudflareTunnel {
  accountId: string;
  tunnelId: string;
}

/** Null when this Eva has no domain for the lasting addresses of computers. */
export function cloudflareAccess(): CloudflareAccess | null {
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  const domain = process.env.COMPUTER_PREVIEW_DOMAIN?.trim().toLowerCase();
  return apiToken && domain ? { apiToken, domain } : null;
}

class CloudflareError extends Error {
  constructor(
    readonly status: number,
    readonly codes: number[],
    message: string,
  ) {
    super(message);
  }
}

const envelopeSchema = z.object({
  success: z.boolean(),
  errors: z.array(z.object({ code: z.number(), message: z.string() })).nullish(),
  result: z.json().optional(),
});
const idSchema = z.object({ id: z.string() });
const idsSchema = z.array(idSchema);
const anySchema = z.json().optional();
const textSchema = z.string();
const zonesSchema = z.array(z.object({ id: z.string(), account: idSchema }));

async function call<T>(
  { apiToken }: CloudflareAccess,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  schema: z.ZodType<T>,
  body?: object,
): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { authorization: `Bearer ${apiToken}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const { success, errors, result } = envelopeSchema.parse(await response.json());
  if (!success) {
    const problems = errors ?? [];
    throw new CloudflareError(
      response.status,
      problems.map(({ code }) => code),
      `Cloudflare ${method} ${path}: ${response.status} ${problems.map(({ code, message }) => `${code} ${message}`).join("; ")}`,
    );
  }
  return schema.parse(result);
}

async function deleteIfThere(access: CloudflareAccess, path: string): Promise<void> {
  try {
    await call(access, "DELETE", path, anySchema);
  } catch (error) {
    if (!(error instanceof CloudflareError && error.status === 404)) throw error;
  }
}

export async function findZone(
  access: CloudflareAccess,
): Promise<{ zoneId: string; accountId: string }> {
  const query = new URLSearchParams({ name: access.domain });
  const [zone] = await call(access, "GET", `/zones?${query}`, zonesSchema);
  if (!zone) throw new Error(`The Cloudflare token cannot see the zone ${access.domain}`);
  return { zoneId: zone.id, accountId: zone.account.id };
}

/** Finds or makes the tunnel with this name, and sends all its traffic to one local port. */
export async function haveTunnel(
  access: CloudflareAccess,
  accountId: string,
  { name, port }: { name: string; port: number },
): Promise<{ tunnelId: string; tunnelToken: string }> {
  const tunnels = `/accounts/${accountId}/cfd_tunnel`;
  const find = async () => {
    const query = new URLSearchParams({ name, is_deleted: "false" });
    return (await call(access, "GET", `${tunnels}?${query}`, idsSchema))[0];
  };
  const make = () =>
    call(access, "POST", tunnels, idSchema, { name, config_src: "cloudflare" }).catch(async (error) => {
      const madeByAnotherPort = await find();
      if (!madeByAnotherPort) throw error;
      return madeByAnotherPort;
    });
  const { id } = (await find()) ?? (await make());
  const [tunnelToken] = await Promise.all([
    call(access, "GET", `${tunnels}/${id}/token`, textSchema),
    call(access, "PUT", `${tunnels}/${id}/configurations`, anySchema, {
      config: { ingress: [{ service: `http://localhost:${port}` }] },
    }),
  ]);
  return { tunnelId: id, tunnelToken };
}

/** Makes the host lead to the tunnel, and returns the id of its DNS record. */
export async function pointHost(
  access: CloudflareAccess,
  zoneId: string,
  host: string,
  tunnelId: string,
): Promise<string> {
  const records = `/zones/${zoneId}/dns_records`;
  const record = { type: "CNAME", name: host, content: `${tunnelId}.cfargotunnel.com`, proxied: true };
  try {
    return (await call(access, "POST", records, idSchema, record)).id;
  } catch (error) {
    if (!(error instanceof CloudflareError && error.codes.some((code) => HOST_EXISTS.includes(code)))) throw error;
    const query = new URLSearchParams({ name: host });
    const [known] = await call(access, "GET", `${records}?${query}`, idsSchema);
    if (!known) throw error;
    return (await call(access, "PATCH", `${records}/${known.id}`, idSchema, record)).id;
  }
}

export async function deleteHost(access: CloudflareAccess, zoneId: string, recordId: string): Promise<void> {
  await deleteIfThere(access, `/zones/${zoneId}/dns_records/${recordId}`);
}

/** The connections go first, because Cloudflare keeps a tunnel that has some. */
export async function deleteTunnel(
  access: CloudflareAccess,
  { accountId, tunnelId }: CloudflareTunnel,
): Promise<void> {
  const tunnel = `/accounts/${accountId}/cfd_tunnel/${tunnelId}`;
  await deleteIfThere(access, `${tunnel}/connections`);
  await deleteIfThere(access, tunnel);
}
