import { createHash, randomInt } from "node:crypto";
import { hostname } from "node:os";
import { request, type IncomingMessage } from "node:http";
import { z } from "zod";
import {
  COMPUTER_CONTAINER_LABEL,
  type ComputerContainer,
  type OwnFolder,
} from "@eva/shared/computerProtocol";
import { DOCKERFILE } from "./image";
import { LINK_KEY, hasOldConnector } from "./link";
import {
  lookAtFolderScript,
  ownFolderMounts,
  readFolderLook,
  setUpFolderScript,
  type Mount,
} from "./ownFolder";

const SOCKET = "/var/run/docker.sock";
const SUBNET_TRIES = 12;
const TAR_BLOCK = 512;
const EXEC_FRAME_HEADER = 8;
const LET_SELINUX_SHOW_FOLDER = ["label=disable"];

/**
 * The container that a command names is not on this computer, or Eva did not
 * make it. Every command goes through `ownContainer`, so none can reach
 * another container on the computer.
 */
export class ContainerGoneError extends Error {}

class DockerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const messageSchema = z.object({ message: z.string() });
const idSchema = z.object({ Id: z.string() });
const infoSchema = z.object({
  NCPU: z.number(),
  MemTotal: z.number(),
  OperatingSystem: z.string(),
  KernelVersion: z.string(),
  OSType: z.string(),
  Architecture: z.string(),
});
const containerSchema = z.object({
  Id: z.string(),
  State: z.object({ Running: z.boolean() }),
  Config: z.object({
    Labels: z.record(z.string(), z.string()).nullable(),
  }),
  HostConfig: z.object({ NanoCpus: z.number(), Memory: z.number() }),
});
const imagesSchema = z.array(z.object({ RepoTags: z.array(z.string()) }));
const listSchema = z.array(z.object({ Names: z.array(z.string()) }));
const diskSchema = z.object({
  LayersSize: z.number().default(0),
  Containers: z.array(z.object({ SizeRw: z.number().default(0) })).nullable(),
  Volumes: z
    .array(z.object({ UsageData: z.object({ Size: z.number() }).nullish() }))
    .nullable(),
  BuildCache: z.array(z.object({ Size: z.number(), Shared: z.boolean() })).nullable(),
});
const execStateSchema = z.object({ ExitCode: z.number().nullable() });
const waitSchema = z.object({ StatusCode: z.number() });

async function readAll(response: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of response) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function open(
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

function isStatus(error: unknown, status: number): boolean {
  return error instanceof DockerError && error.status === status;
}

function oneFileTar(name: string, content: Buffer): Buffer {
  const header = Buffer.alloc(TAR_BLOCK);
  header.write(name, 0);
  header.write("0000644\0", 100);
  header.write("0000000\0", 108);
  header.write("0000000\0", 116);
  header.write(`${content.length.toString(8).padStart(11, "0")}\0`, 124);
  header.write("00000000000\0", 136);
  header.write("        ", 148);
  header.write("0", 156);
  header.write("ustar\u000000", 257);
  const sum = header.reduce((total, byte) => total + byte, 0);
  header.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
  const padding = Buffer.alloc((TAR_BLOCK - (content.length % TAR_BLOCK)) % TAR_BLOCK);
  return Buffer.concat([header, content, padding, Buffer.alloc(TAR_BLOCK * 2)]);
}

const IMAGE_VERSION = createHash("sha256").update(DOCKERFILE).digest("hex").slice(0, 12);
const IMAGE_NAME = `eva-chat-${LINK_KEY}`;
const IMAGE = `${IMAGE_NAME}:${IMAGE_VERSION}`;
const IMAGE_NAME_BEFORE_LINKS = "eva-chat";
const SNAPSHOT_IMAGE = `${IMAGE_NAME}-repos`;
const SNAPSHOT_LABEL = `eva.snapshot=${LINK_KEY}`;

async function chatImages(): Promise<string[]> {
  const filters = encodeURIComponent(JSON.stringify({ reference: ["eva-chat*"] }));
  const images = imagesSchema.parse(
    JSON.parse(await call("GET", `/images/json?filters=${filters}`)),
  );
  return images.flatMap((image) => image.RepoTags);
}

/**
 * Builds the image unless this computer has it. Each link has a name of its own
 * for the image, so that one Eva never deletes the image of another.
 */
export async function ensureImage(): Promise<void> {
  const tags = await chatImages();
  if (!tags.includes(IMAGE)) {
    const same = tags.find((tag) => tag.endsWith(`:${IMAGE_VERSION}`));
    if (same) await call("POST", `/images/${same}/tag?repo=${IMAGE_NAME}&tag=${IMAGE_VERSION}`);
    else await buildImage();
  }
  await removeImages(IMAGE);
}

async function buildImage(): Promise<void> {
  const log = await call(
    "POST",
    `/build?t=${IMAGE}&rm=true&forcerm=true`,
    oneFileTar("Dockerfile", Buffer.from(DOCKERFILE)),
  );
  try {
    await call("GET", `/images/${IMAGE}/json`);
  } catch {
    throw new Error(`The image did not build: ${log.slice(-600)}`);
  }
}

async function removeImages(except?: string): Promise<void> {
  const own = (await hasOldConnector(call)) ? [IMAGE_NAME] : [IMAGE_NAME, IMAGE_NAME_BEFORE_LINKS];
  for (const tag of await chatImages()) {
    if (tag === except || !own.includes(tag.split(":")[0] ?? "")) continue;
    await call("DELETE", `/images/${tag}`).catch(() => undefined);
  }
}

async function createNetwork(name: string): Promise<void> {
  for (let tries = 1; ; tries += 1) {
    const Subnet = `10.${randomInt(200, 250)}.${randomInt(256)}.${randomInt(32) * 8}/29`;
    try {
      await call("POST", "/networks/create", {
        Name: name,
        Labels: { [COMPUTER_CONTAINER_LABEL]: "true" },
        IPAM: { Config: [{ Subnet }] },
      });
      return;
    } catch (error) {
      if (tries === SUBNET_TRIES || !isOverlapError(error)) throw error;
    }
  }
}

function isOverlapError(error: unknown): boolean {
  return error instanceof DockerError && /overlap/i.test(error.message);
}

async function removeNetwork(name: string): Promise<void> {
  await call("POST", `/networks/${name}/disconnect`, {
    Container: hostname(),
    Force: true,
  }).catch(() => undefined);
  await call("DELETE", `/networks/${name}`).catch(() => undefined);
}

/**
 * Puts the runner on a chat's network, to reach the ports of that chat. Each
 * chat has a network of its own, so no chat can reach another. Docker's own
 * address pool ends after about 30 networks, so each one takes a small range.
 */
export async function joinNetwork(name: string): Promise<void> {
  await ownContainer(name);
  try {
    await call("POST", `/networks/${name}/connect`, { Container: hostname() });
  } catch (error) {
    if (!isStatus(error, 403) && !isStatus(error, 409)) throw error;
  }
}

async function dockerInfo(): Promise<z.infer<typeof infoSchema>> {
  return infoSchema.parse(JSON.parse(await call("GET", "/info")));
}

const isDockerDesktop = (info: { OperatingSystem: string }) =>
  info.OperatingSystem === "Docker Desktop";

function platformName(info: { OperatingSystem: string; KernelVersion: string }): string {
  if (isDockerDesktop(info) || !info.KernelVersion.includes("microsoft")) {
    return info.OperatingSystem;
  }
  const inLinuxOfSetUp = info.OperatingSystem.startsWith("Alpine");
  return inLinuxOfSetUp ? "Windows" : `${info.OperatingSystem} on Windows`;
}

export async function systemInfo() {
  const info = await dockerInfo();
  return {
    platform: `${platformName(info)} (${info.Architecture})`,
    vcpus: info.NCPU,
    memoryGb: Math.round(info.MemTotal / 1024 ** 3),
  };
}

/**
 * What images, containers, volumes and the build cache take on the disk. The
 * version in the path keeps the shape of the answer, which newer ones change.
 */
export async function diskUsedBytes(): Promise<number> {
  const disk = diskSchema.parse(JSON.parse(await call("GET", "/v1.44/system/df")));
  const sizes = [
    disk.LayersSize,
    ...(disk.Containers ?? []).map(({ SizeRw }) => SizeRw),
    ...(disk.Volumes ?? []).map(({ UsageData }) => Math.max(0, UsageData?.Size ?? 0)),
    ...(disk.BuildCache ?? []).map(({ Size, Shared }) => (Shared ? 0 : Size)),
  ];
  return sizes.reduce((total, size) => total + size, 0);
}

export async function removeSelf(self: string): Promise<void> {
  await call("DELETE", `/containers/${self}?force=true`);
}

async function ownContainer(name: string): Promise<z.infer<typeof containerSchema>> {
  let text: string;
  try {
    text = await call("GET", `/containers/${name}/json`);
  } catch (error) {
    if (isStatus(error, 404)) throw new ContainerGoneError(name);
    throw error;
  }
  const container = containerSchema.parse(JSON.parse(text));
  if (!container.Config.Labels?.[COMPUTER_CONTAINER_LABEL]) {
    throw new ContainerGoneError(name);
  }
  return container;
}

export async function inspect(name: string): Promise<ComputerContainer> {
  const container = await ownContainer(name);
  return {
    running: container.State.Running,
    labels: container.Config.Labels ?? {},
    vcpus: Math.round(container.HostConfig.NanoCpus / 1e9),
    memoryMb: Math.round(container.HostConfig.Memory / 1024 ** 2),
  };
}

interface NewContainer {
  name: string;
  vcpus: number;
  memoryGb: number;
  labels: Record<string, string>;
}

async function createLimited(options: NewContainer, image: string, mounts: Mount[]): Promise<void> {
  const { NCPU, MemTotal } = await dockerInfo();
  const limits = {
    NanoCpus: Math.min(options.vcpus, NCPU) * 1e9,
    Memory: Math.min(options.memoryGb * 1024 ** 3, Math.floor(MemTotal * 0.8)),
  };
  try {
    await createStarted(options, image, mounts, limits);
  } catch (error) {
    if (!isCgroupError(error)) throw error;
    await createStarted(options, image, mounts, {});
  }
}

export async function create(
  options: NewContainer & { copyOf?: string; ownFolder?: OwnFolder },
): Promise<ComputerContainer> {
  const image = options.copyOf ? await copyImage(options.copyOf) : IMAGE;
  const mounts = options.ownFolder ? await lookAtFolder(options.ownFolder) : [];
  try {
    await createLimited(options, image, mounts);
  } finally {
    if (options.copyOf) {
      await call("DELETE", `/images/${image}?noprune=true`).catch(() => undefined);
    }
  }
  if (options.ownFolder) await setUpFolder(options.name, options.ownFolder, mounts);
  return await inspect(options.name);
}

export async function restore(
  options: NewContainer & { snapshot: string },
): Promise<ComputerContainer> {
  await createLimited(options, `${SNAPSHOT_IMAGE}:${options.snapshot}`, []);
  return await inspect(options.name);
}

const saves = new Map<string, Promise<void>>();

/**
 * Keeps the files of a container as an image, from which new chats start. This
 * takes minutes on a slow disk, and Eva asks again when it had to stop waiting.
 */
export async function saveSnapshot(name: string, snapshot: string): Promise<void> {
  const saving = saves.get(snapshot) ?? commit(name, snapshot).finally(() => saves.delete(snapshot));
  saves.set(snapshot, saving);
  await saving;
}

async function commit(name: string, snapshot: string): Promise<void> {
  if ((await chatImages()).includes(`${SNAPSHOT_IMAGE}:${snapshot}`)) return;
  await ownContainer(name);
  const query = new URLSearchParams({
    container: name,
    repo: SNAPSHOT_IMAGE,
    tag: snapshot,
    changes: `LABEL ${SNAPSHOT_LABEL}`,
  });
  await call("POST", `/commit?${query}`, {});
}

/**
 * Chats that started from the snapshot go on. Its disk space comes back after the
 * last one. Eva can stop to wait for a slow save, so that one ends first.
 */
export async function forgetSnapshot(snapshot: string): Promise<void> {
  await saves.get(snapshot)?.catch(() => undefined);
  await call("DELETE", `/images/${SNAPSHOT_IMAGE}:${snapshot}?force=true`).catch((error) => {
    if (!isStatus(error, 404)) throw error;
  });
  await freeSnapshots();
}

async function freeSnapshots(): Promise<void> {
  const filters = JSON.stringify({ dangling: ["true"], label: [SNAPSHOT_LABEL] });
  await call("POST", `/images/prune?filters=${encodeURIComponent(filters)}`).catch((error) =>
    console.error(`free snapshots: ${error}`),
  );
}

async function lookAtFolder(folder: OwnFolder): Promise<Mount[]> {
  const windowsDrives = isDockerDesktop(await dockerInfo()) ? "/run/desktop/mnt/host" : "/mnt";
  const mounts = ownFolderMounts(folder, windowsDrives, []);
  const { Id } = idSchema.parse(
    JSON.parse(
      await call("POST", "/containers/create", {
        Image: IMAGE,
        Cmd: ["bash", "-c", lookAtFolderScript(folder)],
        HostConfig: { NetworkMode: "none", Mounts: mounts, SecurityOpt: LET_SELINUX_SHOW_FOLDER },
      }).catch((error) => {
        if (!/bind source path does not exist/i.test(String(error))) throw error;
        throw new Error(`There is no folder ${folder.path} on this computer.`);
      }),
    ),
  );
  try {
    await call("POST", `/containers/${Id}/start`);
    const { StatusCode } = waitSchema.parse(
      JSON.parse(await call("POST", `/containers/${Id}/wait`)),
    );
    const logs = await open("GET", `/containers/${Id}/logs?stdout=true&stderr=true`);
    const output = joinFrames(await readAll(logs)).trim();
    if (StatusCode !== 0) throw new Error(output);
    return ownFolderMounts(folder, windowsDrives, readFolderLook(output));
  } finally {
    await call("DELETE", `/containers/${Id}?force=true&v=true`).catch(() => undefined);
  }
}

async function setUpFolder(name: string, folder: OwnFolder, mounts: Mount[]): Promise<void> {
  try {
    const { exitCode, output } = await exec(name, setUpFolderScript(folder, mounts), {
      timeoutSeconds: 120,
      detached: false,
    });
    if (exitCode !== 0) throw new Error(output.trim());
  } catch (error) {
    await remove(name);
    throw error;
  }
}

function isCgroupError(error: unknown): boolean {
  return error instanceof DockerError && error.message.includes("cgroup");
}

async function createStarted(
  { name, labels }: { name: string; labels: Record<string, string> },
  image: string,
  mounts: Mount[],
  limits: { NanoCpus?: number; Memory?: number },
): Promise<void> {
  await createNetwork(name);
  try {
    await call("POST", `/containers/create?name=${name}`, {
      Image: image,
      Cmd: ["sleep", "infinity"],
      Labels: labels,
      HostConfig: {
        Init: true,
        NetworkMode: name,
        ShmSize: 1024 ** 3,
        ...(mounts.length > 0 ? { Mounts: mounts, SecurityOpt: LET_SELINUX_SHOW_FOLDER } : {}),
        ...limits,
      },
    });
    await start(name);
  } catch (error) {
    await call("DELETE", `/containers/${name}?force=true&v=true`).catch(() => undefined);
    await removeNetwork(name);
    throw error;
  }
}

async function copyImage(source: string): Promise<string> {
  await ownContainer(source);
  const { Id } = idSchema.parse(
    JSON.parse(await call("POST", `/commit?container=${source}&pause=true`, {})),
  );
  return Id;
}

export async function start(name: string): Promise<void> {
  await ownContainer(name);
  await call("POST", `/containers/${name}/start`);
}

export async function stop(name: string): Promise<void> {
  await ownContainer(name);
  await call("POST", `/containers/${name}/stop?t=5`);
}

async function chatNames(label: string, which: "running" | "all"): Promise<string[]> {
  const filters = encodeURIComponent(JSON.stringify({ label: [label] }));
  const chats = listSchema.parse(
    JSON.parse(await call("GET", `/containers/json?all=${which === "all"}&filters=${filters}`)),
  );
  return chats.map(({ Names }) => (Names[0] ?? "").replace(/^\//, ""));
}

/**
 * Deletes the chats of one linked computer with their files, and the images. A
 * folder of the person stays: Docker only shows it to a chat.
 */
export async function removeEverything(computerId: string): Promise<void> {
  for (const name of await chatNames(`${COMPUTER_CONTAINER_LABEL}=${computerId}`, "all")) {
    await remove(name).catch((error) => console.error(`remove ${name}: ${error}`));
  }
  await removeImages();
  const snapshots = (await chatImages()).filter((tag) => tag.startsWith(`${SNAPSHOT_IMAGE}:`));
  for (const tag of snapshots) {
    await call("DELETE", `/images/${tag}?force=true`).catch((error) => console.error(`remove ${tag}: ${error}`));
  }
}

/** Stops the chats of one linked computer. Their files stay. */
export async function stopChatsOf(computerId: string): Promise<void> {
  await stopChats(await chatNames(`${COMPUTER_CONTAINER_LABEL}=${computerId}`, "running"));
}

/** Stops the chats with these container names that still run. */
export async function stopChats(names: string[]): Promise<void> {
  const running = await chatNames(COMPUTER_CONTAINER_LABEL, "running");
  await Promise.all(
    running.filter((name) => names.includes(name)).map((name) =>
      stop(name).catch((error) => console.error(`stop ${name}: ${error}`)),
    ),
  );
}

export async function remove(name: string): Promise<void> {
  await ownContainer(name);
  await call("DELETE", `/containers/${name}?force=true&v=true`);
  await removeNetwork(name);
  await freeSnapshots();
}

function joinFrames(stream: Buffer): string {
  const parts: Buffer[] = [];
  let at = 0;
  while (at + EXEC_FRAME_HEADER <= stream.length) {
    const size = stream.readUInt32BE(at + 4);
    at += EXEC_FRAME_HEADER;
    parts.push(stream.subarray(at, at + size));
    at += size;
  }
  return Buffer.concat(parts).toString("utf8");
}

export async function exec(
  name: string,
  script: string,
  options: { timeoutSeconds: number; detached: boolean },
): Promise<{ exitCode: number; output: string }> {
  const container = await ownContainer(name);
  if (!container.State.Running) throw new Error("the sandbox is stopped");
  const { Id } = idSchema.parse(
    JSON.parse(
      await call("POST", `/containers/${name}/exec`, {
        User: "root",
        AttachStdout: !options.detached,
        AttachStderr: !options.detached,
        Cmd: options.detached
          ? ["bash", "-c", script]
          : ["timeout", "-k", "5", String(options.timeoutSeconds), "bash", "-c", script],
      }),
    ),
  );
  const response = await open("POST", `/exec/${Id}/start`, {
    Detach: options.detached,
    Tty: false,
  });
  const stream = await readAll(response);
  if ((response.statusCode ?? 0) >= 400) throw new Error(stream.toString("utf8"));
  if (options.detached) return { exitCode: 0, output: "" };
  const { ExitCode } = execStateSchema.parse(
    JSON.parse(await call("GET", `/exec/${Id}/json`)),
  );
  return { exitCode: ExitCode ?? -1, output: joinFrames(stream) };
}
