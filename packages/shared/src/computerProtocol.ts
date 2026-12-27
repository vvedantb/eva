import { z } from "zod";

/** Set on every container the runner makes; it refuses to touch any other. */
export const COMPUTER_CONTAINER_LABEL = "eva.computer";

/** Older than this since the last sign of life, a computer shows as offline. */
export const COMPUTER_OFFLINE_MS = 70_000;

export const COMPUTER_HEARTBEAT_MS = 25_000;

/** A computer has this name until its set-up sends the name of the machine. */
export const NEW_COMPUTER_NAME = "New computer";

/** What the set-up command reports. An empty `problem` means that all is well. */
export const computerProgressSchema = z.object({
  name: z.string().transform((name) => name.trim().slice(0, 60)),
  step: z.enum(["linux", "restart", "docker", "connect"]),
  problem: z.string().transform((problem) => problem.trim().slice(0, 500)),
});
export type ComputerInstallStep = z.infer<typeof computerProgressSchema>["step"];

const CONTAINER_NAME = /^eva-(folder-)?[a-z0-9]+$/;
const target = { name: z.string().regex(CONTAINER_NAME) };

/** A folder of the computer, and the `owner/name` that it must be a clone of. */
export const ownFolderSchema = z.object({ path: z.string(), repo: z.string() });
export type OwnFolder = z.infer<typeof ownFolderSchema>;

/**
 * What Eva can ask a computer to do. Everything happens in one container. Only
 * `ownFolder` opens a folder of the computer in it. A `tunnel` with a `host` uses
 * that lasting address, and without one gets an address for now.
 */
export const computerRequestSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("create"),
    ...target,
    vcpus: z.number(),
    memoryGb: z.number(),
    labels: z.record(z.string(), z.string()),
    copyOf: z.string().optional(),
    ownFolder: ownFolderSchema.optional(),
  }),
  z.object({ op: z.literal("inspect"), ...target }),
  z.object({ op: z.literal("start"), ...target }),
  z.object({ op: z.literal("stop"), ...target }),
  z.object({ op: z.literal("remove"), ...target }),
  z.object({
    op: z.literal("exec"),
    ...target,
    script: z.string(),
    timeoutSeconds: z.number(),
    detached: z.boolean(),
  }),
  z.object({
    op: z.literal("append"),
    ...target,
    path: z.string(),
    base64: z.string(),
  }),
  z.object({ op: z.literal("tunnel"), ...target, port: z.number(), host: z.string().optional() }),
]);
export type ComputerRequest = z.infer<typeof computerRequestSchema>;

export const computerContainerSchema = z.object({
  running: z.boolean(),
  labels: z.record(z.string(), z.string()),
  vcpus: z.number(),
  memoryMb: z.number(),
});
export type ComputerContainer = z.infer<typeof computerContainerSchema>;

export const computerExecSchema = z.object({
  exitCode: z.number(),
  output: z.string(),
});

export const computerTunnelSchema = z.object({ url: z.string() });

/** `gone` means that the container does not exist on the computer any more. */
export const computerReplySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("container"), container: computerContainerSchema }),
  z.object({ kind: z.literal("exec"), ...computerExecSchema.shape }),
  z.object({ kind: z.literal("tunnel"), ...computerTunnelSchema.shape }),
  z.object({ kind: z.literal("done") }),
  z.object({ kind: z.literal("gone") }),
  z.object({ kind: z.literal("failed"), message: z.string() }),
]);
export type ComputerReply = z.infer<typeof computerReplySchema>;

/** Where the connector takes the traffic of its lasting addresses, inside its own container. */
export const COMPUTER_PROXY_PORT = 8790;

/** Lets a computer serve the lasting addresses of its chats. */
export const computerTunnelKeySchema = z.object({ tunnelToken: z.string() });
export type ComputerTunnelKey = z.infer<typeof computerTunnelKeySchema>;

const HOST_SIGNATURE_CHARS = 16;

function toHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * The first part of the lasting address of one port of one chat. The computer
 * reads the container and port from it, so an address works as soon as the
 * computer is back. The signature keeps ports closed that Eva did not open.
 */
export async function computerHostLabel(token: string, name: string, port: number): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(`eva-computer-host:${token}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(`${name}:${port}`)));
  return `${name}-${port}-${signature.slice(0, HOST_SIGNATURE_CHARS)}`;
}

/** The container and port that a lasting address names, or null when Eva did not make it. */
export async function readComputerHost(
  token: string,
  host: string,
): Promise<{ name: string; port: number } | null> {
  const label = host.split(".")[0] ?? "";
  const [, name, port] = /^(.+)-(\d{1,5})-[0-9a-f]+$/.exec(label) ?? [];
  if (!name || !port || !CONTAINER_NAME.test(name)) return null;
  const isSigned = (await computerHostLabel(token, name, Number(port))) === label;
  return isSigned ? { name, port: Number(port) } : null;
}

const IV_BYTES = 12;

async function keyFor(token: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`eva-computer-payload:${token}`),
  );
  return await crypto.subtle.importKey("raw", digest, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

async function pipe(
  bytes: Uint8Array<ArrayBuffer>,
  through: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(through);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** What the server stores to recognise a computer's token. */
export async function hashComputerToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`eva-computer-login:${token}`),
  );
  return toHex(digest);
}

/**
 * Compresses and encrypts a message. Commands carry secrets, and the
 * database row between the two sides must not show them.
 */
export async function sealForComputer(
  token: string,
  message: ComputerRequest | ComputerReply | ComputerTunnelKey,
): Promise<ArrayBuffer> {
  const packed = await pipe(
    new TextEncoder().encode(JSON.stringify(message)),
    new CompressionStream("gzip"),
  );
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await keyFor(token),
    packed,
  );
  const out = new Uint8Array(IV_BYTES + sealed.byteLength);
  out.set(iv);
  out.set(new Uint8Array(sealed), IV_BYTES);
  return out.buffer;
}

export async function openFromComputer<T>(
  token: string,
  sealed: ArrayBuffer,
  schema: z.ZodType<T>,
): Promise<T> {
  const bytes = new Uint8Array(sealed);
  const packed = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.slice(0, IV_BYTES) },
    await keyFor(token),
    bytes.slice(IV_BYTES),
  );
  const plain = await pipe(
    new Uint8Array(packed),
    new DecompressionStream("gzip"),
  );
  return schema.parse(JSON.parse(new TextDecoder().decode(plain)));
}
