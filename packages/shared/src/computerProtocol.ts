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

const target = { name: z.string().regex(/^eva-(folder-)?[a-z0-9]+$/) };
const newContainer = {
  ...target,
  vcpus: z.number(),
  memoryGb: z.number(),
  labels: z.record(z.string(), z.string()),
};
const snapshot = z.string().regex(/^snap[a-f0-9]+$/);

/** A folder of the computer, and the `owner/name` that it must be a clone of. */
export const ownFolderSchema = z.object({ path: z.string(), repo: z.string() });
export type OwnFolder = z.infer<typeof ownFolderSchema>;

/**
 * What Eva can ask a computer to do. Everything happens in one container. Only
 * `ownFolder` opens a folder of the computer in it. `save` keeps the files of a
 * container as a snapshot, and `restore` makes a container that starts from one.
 */
export const computerRequestSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("create"),
    ...newContainer,
    copyOf: z.string().optional(),
    ownFolder: ownFolderSchema.optional(),
  }),
  z.object({ op: z.literal("restore"), ...newContainer, snapshot }),
  z.object({ op: z.literal("save"), ...target, snapshot }),
  z.object({ op: z.literal("forget"), snapshot }),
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
  z.object({ op: z.literal("tunnel"), ...target, port: z.number() }),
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
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Compresses and encrypts a request or reply. Commands carry secrets, and the
 * database row between the two sides must not show them.
 */
export async function sealForComputer(
  token: string,
  message: ComputerRequest | ComputerReply,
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
