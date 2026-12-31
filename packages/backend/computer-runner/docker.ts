import { createHash, randomInt } from "node:crypto";
import { hostname } from "node:os";
import { z } from "zod";
import { COMPUTER_CONTAINER_LABEL, type ComputerContainer } from "@eva/shared/computerProtocol";
import { CHAT_COMMAND, DOCKER_DATA, SHARED_LAYERS } from "./chatDocker";
import { afterCopy, inTurn } from "./copyTurns";
import { DockerError, call, isStatus, open, readAll } from "./dockerApi";
import { COPY_PREFIX, copyData, hasVolume, removeUnusedImages, removeVolume, volumesWith } from "./dockerData";
import { CONTROL, PREPARE_CONTROL, testControl } from "./control";
import { DOCKERFILE } from "./image";
import { LINK_KEY, hasOldConnector } from "./link";
import { chatWalls, restartWslLinux, updateWslLinux } from "./walls";

const SUBNET_TRIES = 12;
const PROCESSORS_KEPT_FREE = 1;
const MEMORY_FOR_CHATS = 0.8;
const ENDS_BEFORE_DOCKER = 500;
const TAR_BLOCK = 512;
const EXEC_FRAME_HEADER = 8;

/**
 * The container that a command names is not on this computer, or Eva did not
 * make it. Every command goes through `ownContainer`, so none can reach
 * another container on the computer.
 */
export class ContainerGoneError extends Error {}

const idSchema = z.object({ Id: z.string() });
const infoSchema = z.object({
  NCPU: z.number(),
  MemTotal: z.number(),
  OperatingSystem: z.string(),
  KernelVersion: z.string(),
  OSType: z.string(),
  Architecture: z.string(),
  DriverStatus: z.array(z.array(z.string())).nullish(),
});
const containerSchema = z.object({
  Id: z.string(),
  Image: z.string(),
  State: z.object({ Running: z.boolean() }),
  Config: z.object({
    Labels: z.record(z.string(), z.string()).nullable(),
  }),
  HostConfig: z.object({
    NanoCpus: z.number(),
    Memory: z.number(),
    SecurityOpt: z.array(z.string()).nullish(),
    Privileged: z.boolean(),
  }),
  Mounts: z.array(z.object({ Name: z.string().optional(), Destination: z.string() })),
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
const forkImage = (name: string) => `${SNAPSHOT_IMAGE}:${name}`;
const snapshotVolume = (snapshot: string) => `${SNAPSHOT_IMAGE}-${snapshot}`;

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

async function builtImage(): Promise<string> {
  const built = (await chatImages()).filter((tag) => tag.startsWith(`${IMAGE_NAME}:`));
  const image = built.includes(IMAGE) ? IMAGE : built[0];
  if (!image) throw new Error("The computer still prepares the sandbox image. Try again in some minutes.");
  return image;
}

/**
 * Tries what this computer allows: chats with a Docker of their own, and chats that
 * control the computer. Eva's Linux on Windows from an older set-up is not ready for
 * that: it gets the new scripts, and starts again when no chat is awake.
 */
export async function prepareWalls(): Promise<void> {
  const canChange = isWslLinux(await dockerInfo()) && (await updateWslLinux(IMAGE));
  controllable = await testControl(IMAGE);
  restartHelps = canChange && !(controllable && (await allowsDocker()));
  if (restartHelps && (await isIdle())) await restartLinux();
}

let controllable = false;
let restartHelps = false;
let restart: Promise<void> | undefined;

/** True when chats were awake at the start, so that Eva's Linux on Windows still waits for its restart. */
export const needsRestart = () => restartHelps;

export async function restartLinux(): Promise<void> {
  restart = restartWslLinux(IMAGE).finally(() => (restart = undefined));
  await restart;
}

const allowsDocker = async () => Object.keys(await chatWalls(builtImage)).length > 0;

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

const isWslLinux = (info: { OperatingSystem: string; KernelVersion: string }) =>
  info.KernelVersion.includes("microsoft") && info.OperatingSystem.startsWith("Alpine");

function platformName(info: { OperatingSystem: string; KernelVersion: string }): string {
  if (isWslLinux(info)) return "Windows";
  return isDockerDesktop(info) || !info.KernelVersion.includes("microsoft")
    ? info.OperatingSystem
    : `${info.OperatingSystem} on Windows`;
}

export async function systemInfo() {
  const info = await dockerInfo();
  return {
    platform: `${platformName(info)} (${info.Architecture})`,
    vcpus: info.NCPU,
    memoryGb: Math.round(info.MemTotal / 1024 ** 3),
    controllable,
  };
}

const layersHoldChats = (info: z.infer<typeof infoSchema>) =>
  (info.DriverStatus ?? []).some((row) => row.includes("io.containerd.snapshotter.v1"));

/**
 * What images, containers, volumes and the build cache take on the disk. The
 * version in the path keeps the shape of the answer, which newer ones change. With
 * containerd's image store, which Docker 29 starts with, the size of the layers
 * already has each container's own files in it.
 */
export async function diskUsedBytes(): Promise<number> {
  const [df, info] = await Promise.all([call("GET", "/v1.44/system/df"), dockerInfo()]);
  const disk = diskSchema.parse(JSON.parse(df));
  const sizes = [
    disk.LayersSize,
    ...(layersHoldChats(info) ? [] : (disk.Containers ?? []).map(({ SizeRw }) => SizeRw)),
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
  labels: Record<string, string>;
  controlsComputer?: boolean;
}

interface Start {
  image: string;
  layersVolume?: string;
}

async function chatLimits() {
  const { NCPU, MemTotal } = await dockerInfo();
  const Memory = Math.floor(MemTotal * MEMORY_FOR_CHATS);
  return { NanoCpus: Math.max(1, NCPU - PROCESSORS_KEPT_FREE) * 1e9, Memory, MemorySwap: Memory * 2 };
}

async function createLimited(options: NewContainer, from: Start): Promise<void> {
  try {
    await createStarted(options, from, await chatLimits());
  } catch (error) {
    if (!isCgroupError(error)) throw error;
    await createStarted(options, from, {});
  }
}

async function orRemoveVolume<T>(name: string, work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    await removeVolume(name);
    throw error;
  }
}

async function whilePaused<T>(name: string, work: () => Promise<T>): Promise<T> {
  return await inTurn(name, async () => {
    if (!(await ownContainer(name)).State.Running) return await work();
    await call("POST", `/containers/${name}/pause`);
    try {
      return await work();
    } finally {
      await call("POST", `/containers/${name}/unpause`);
    }
  });
}

/**
 * A connector that ended in the middle of a copy left that chat paused, the copy at
 * work, and volumes and images that no chat has.
 */
export async function cleanUpCopies(computerId: string): Promise<void> {
  const label = `${COMPUTER_CONTAINER_LABEL}=${computerId}`;
  await removeChats((await chatNames(label, "all")).filter((name) => name.startsWith(COPY_PREFIX)));
  const unused = await volumesWith({ label: [label], dangling: ["true"] });
  for (const name of unused) if (!name.startsWith(SNAPSHOT_IMAGE)) await removeVolume(name);
  const forks = (await chatImages()).filter((tag) => tag.startsWith(forkImage("eva-")));
  for (const image of forks) await removeForkImage(image);
  await freeSnapshots();
  for (const name of await chatNames(label, "paused")) {
    await call("POST", `/containers/${name}/unpause`).catch((error) => console.error(`resume ${name}: ${error}`));
  }
}

async function removeForkImage(image: string): Promise<void> {
  await call("DELETE", `/images/${image}?force=true`).catch((error) => console.error(`remove ${image}: ${error}`));
}

async function copyChat(source: string, { name, labels }: NewContainer): Promise<Start> {
  const { Image, Mounts } = await ownContainer(source);
  return await whilePaused(source, async () => {
    await copyData({ from: source, to: name, labels, image: Image, shareLayers: false });
    await orRemoveVolume(name, commitAs(source, name));
    return { image: forkImage(name), layersVolume: Mounts.find(({ Destination }) => Destination === SHARED_LAYERS)?.Name };
  });
}

export async function create(
  options: NewContainer & { copyOf?: string },
): Promise<ComputerContainer> {
  const from = options.copyOf ? await copyChat(options.copyOf, options) : { image: IMAGE };
  try {
    await orRemoveVolume(options.name, createLimited(options, from));
  } finally {
    if (options.copyOf) {
      await removeForkImage(from.image);
    }
  }
  return await inspect(options.name);
}

export async function restore(
  options: NewContainer & { snapshot: string },
): Promise<ComputerContainer> {
  const { name, labels, snapshot } = options;
  const image = `${SNAPSHOT_IMAGE}:${snapshot}`;
  const layersVolume = snapshotVolume(snapshot);
  const hasDocker = await hasVolume(layersVolume);
  if (hasDocker) await copyData({ from: layersVolume, to: name, labels, image, shareLayers: true });
  await orRemoveVolume(name, createLimited(options, hasDocker ? { image, layersVolume } : { image }));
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

async function commitAs(name: string, tag: string): Promise<void> {
  const query = new URLSearchParams({
    container: name,
    repo: SNAPSHOT_IMAGE,
    tag,
    changes: `LABEL ${SNAPSHOT_LABEL}`,
    pause: "false",
  });
  await call("POST", `/commit?${query}`, {});
}

async function commit(name: string, snapshot: string): Promise<void> {
  if ((await chatImages()).includes(`${SNAPSHOT_IMAGE}:${snapshot}`)) return;
  const { Image: image, Config } = await ownContainer(name);
  const [key = "", value = ""] = SNAPSHOT_LABEL.split("=");
  const labels = { ...Config.Labels, [key]: value };
  await whilePaused(name, async () => {
    await copyData({ from: name, to: snapshotVolume(snapshot), labels, image, shareLayers: false });
    await commitAs(name, snapshot);
  });
}

/**
 * Chats that started from the snapshot go on. Its disk space comes back after the
 * last one. Eva can stop to wait for a slow save, so that one ends first. Another save
 * can end during the clean-up, so the list of volumes comes before that of the saves.
 */
export async function forgetSnapshot(snapshot: string): Promise<void> {
  await saves.get(snapshot)?.catch(() => undefined);
  await call("DELETE", `/images/${SNAPSHOT_IMAGE}:${snapshot}?force=true`).catch((error) => {
    if (!isStatus(error, 404)) throw error;
  });
  await freeSnapshots();
}

async function freeSnapshots(): Promise<void> {
  const unused = { label: [SNAPSHOT_LABEL], dangling: ["true"] };
  await removeUnusedImages(unused);
  const volumes = await volumesWith(unused);
  const saving = [...saves.keys()].map(snapshotVolume);
  const saved = (await chatImages()).map((tag) => tag.replace(":", "-"));
  for (const volume of volumes) {
    if (!saving.includes(volume) && !saved.includes(volume)) await removeVolume(volume);
  }
}

function isCgroupError(error: unknown): boolean {
  return error instanceof DockerError && error.message.includes("cgroup");
}

async function createStarted(
  { name, labels, controlsComputer }: NewContainer,
  { image, layersVolume }: Start,
  limits: Partial<Awaited<ReturnType<typeof chatLimits>>>,
): Promise<void> {
  await createNetwork(name);
  try {
    await call("POST", `/containers/create?name=${name}`, {
      Image: image,
      Cmd: CHAT_COMMAND,
      Labels: labels,
      HostConfig: {
        Init: true,
        NetworkMode: name,
        ShmSize: 1024 ** 3,
        OomScoreAdj: ENDS_BEFORE_DOCKER,
        Mounts: [
          { Type: "volume", Source: name, Target: DOCKER_DATA, VolumeOptions: { Labels: labels } },
          ...(layersVolume ? [{ Type: "volume", Source: layersVolume, Target: SHARED_LAYERS, ReadOnly: true }] : []),
        ],
        ...(controlsComputer ? CONTROL : await chatWalls(builtImage)),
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

export async function start(name: string): Promise<void> {
  await Promise.all([afterCopy(name), restart]);
  const { HostConfig, State } = await ownContainer(name);
  if (HostConfig.SecurityOpt?.length && !(await allowsDocker())) {
    throw new Error("This chat has its own Docker, and the computer cannot keep it inside now. Restart the computer, then try again.");
  }
  if (HostConfig.Memory > 0 && !State.Running) {
    await call("POST", `/containers/${name}/update`, await chatLimits()).catch((error) => console.error(`limits of ${name}: ${error}`));
  }
  await call("POST", `/containers/${name}/start`);
  if (!HostConfig.Privileged) return;
  const { exitCode, output } = await execInside(name, PREPARE_CONTROL);
  if (exitCode !== 0) throw new Error(`The way to the computer did not open: ${output}`);
}

export async function stop(name: string): Promise<void> {
  await afterCopy(name);
  await ownContainer(name);
  await call("POST", `/containers/${name}/stop?t=20`);
}

/** True when Eva's Linux can stop without harm to a chat, a copy or a snapshot. */
export async function isIdle(): Promise<boolean> {
  const awake = await Promise.all([
    chatNames(COMPUTER_CONTAINER_LABEL, "running"),
    chatNames(COMPUTER_CONTAINER_LABEL, "paused"),
  ]);
  return awake.flat().length === 0;
}

async function chatNames(label: string, which: "running" | "paused" | "all"): Promise<string[]> {
  const status = which === "all" ? {} : { status: [which] };
  const filters = encodeURIComponent(JSON.stringify({ label: [label], ...status }));
  const chats = listSchema.parse(
    JSON.parse(await call("GET", `/containers/json?all=true&filters=${filters}`)),
  );
  return chats.map(({ Names }) => (Names[0] ?? "").replace(/^\//, ""));
}

async function removeChats(names: string[]): Promise<void> {
  for (const name of names) {
    await remove(name).catch((error) => console.error(`remove ${name}: ${error}`));
  }
}

/**
 * Chats could once work in a folder of the person. An agent that still runs in
 * such a container would take new work there, so the container goes. The folder
 * stays: Docker only showed it to the chat.
 */
export async function removeChatsInFolders(computerId: string): Promise<void> {
  const names = await chatNames(`${COMPUTER_CONTAINER_LABEL}=${computerId}`, "all");
  await removeChats(names.filter((name) => name.startsWith("eva-folder-")));
}

/** Deletes the chats of one linked computer with their files, and the images. */
export async function removeEverything(computerId: string): Promise<void> {
  const label = `${COMPUTER_CONTAINER_LABEL}=${computerId}`;
  await removeChats(await chatNames(label, "all"));
  for (const volume of await volumesWith({ label: [label] })) await removeVolume(volume);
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
  await afterCopy(name);
  await ownContainer(name);
  await call("DELETE", `/containers/${name}?force=true&v=true`);
  await Promise.all([removeVolume(name), removeNetwork(name)]);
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

interface ExecOptions {
  timeoutSeconds: number;
  detached: boolean;
}

interface ExecResult {
  exitCode: number;
  output: string;
}

/** A copy can pause the chat just before the command. Docker then refuses it, so it starts after the copy. */
export async function exec(name: string, script: string, options: ExecOptions): Promise<ExecResult> {
  await afterCopy(name);
  try {
    return await execOnce(name, script, options);
  } catch (error) {
    if (!isStatus(error, 409)) throw error;
    await afterCopy(name);
    return await execOnce(name, script, options);
  }
}

async function execOnce(name: string, script: string, options: ExecOptions): Promise<ExecResult> {
  const container = await ownContainer(name);
  if (!container.State.Running) throw new Error("the sandbox is stopped");
  return options.detached
    ? await execInside(name, ["bash", "-c", script], true)
    : await execInside(name, ["timeout", "-k", "5", String(options.timeoutSeconds), "bash", "-c", script]);
}

async function execInside(name: string, Cmd: string[], detached = false): Promise<ExecResult> {
  const { Id } = idSchema.parse(
    JSON.parse(
      await call("POST", `/containers/${name}/exec`, {
        User: "root",
        AttachStdout: !detached,
        AttachStderr: !detached,
        Cmd,
      }),
    ),
  );
  const response = await open("POST", `/exec/${Id}/start`, { Detach: detached, Tty: false });
  const stream = await readAll(response);
  const status = response.statusCode ?? 0;
  if (status >= 400) throw new DockerError(status, stream.toString("utf8"));
  if (detached) return { exitCode: 0, output: "" };
  const { ExitCode } = execStateSchema.parse(
    JSON.parse(await call("GET", `/exec/${Id}/json`)),
  );
  return { exitCode: ExitCode ?? -1, output: joinFrames(stream) };
}
